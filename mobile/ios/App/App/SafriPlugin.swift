import AuthenticationServices
import Capacitor
import CryptoKit
import Foundation
import Security
import UIKit

/// What Safri needs from the iPhone: encrypted sign-in tokens and "Save to Files" for a backup.
/// The Android twin is SafriPlugin.java; the web side is mobile/src/native.js.
@objc(SafriPlugin)
public class SafriPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "SafriPlugin"
    public let jsName = "Safri"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "loadSecrets", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveSecrets", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveDocument", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "googlePage", returnType: CAPPluginReturnPromise)
    ]

    private var saving: CAPPluginCall?
    private var page: ASWebAuthenticationSession?

    // MARK: Encrypted tokens (the iPhone's Keychain; never copied to another phone)

    private let item: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "app.vercel.safri",
        kSecAttrAccount as String: "secrets"
    ]
    private static let firstRun = "safri-has-run"

    @objc func loadSecrets(_ call: CAPPluginCall) {
        // The Keychain outlives a removed app. After a fresh install nobody should find themselves signed in.
        if !UserDefaults.standard.bool(forKey: Self.firstRun) {
            SecItemDelete(item as CFDictionary)
            UserDefaults.standard.set(true, forKey: Self.firstRun)
        }
        var query = item
        query[kSecReturnData as String] = true
        var found: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &found)
        if status == errSecItemNotFound { return call.resolve(["json": "{}"]) }
        guard status == errSecSuccess, let data = found as? Data, let json = String(data: data, encoding: .utf8) else {
            return call.reject("The saved sign-in could not be read (\(status))")
        }
        call.resolve(["json": json])
    }

    @objc func saveSecrets(_ call: CAPPluginCall) {
        guard let data = call.getString("json")?.data(using: .utf8) else { return call.reject("json is missing") }
        let value: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]
        var status = SecItemUpdate(item as CFDictionary, value as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(item.merging(value) { _, new in new } as CFDictionary, nil)
        }
        if status == errSecSuccess { call.resolve() } else { call.reject("The sign-in could not be stored (\(status))") }
    }

    // MARK: Google's sign-in page (the rest is in mobile/src/google-iphone.js)

    @objc func googlePage(_ call: CAPPluginCall) {
        guard let address = call.getString("url"), let verifier = call.getString("verifier"), let scheme = call.getString("scheme") else {
            return call.reject("url, verifier or scheme is missing")
        }
        let challenge = Data(SHA256.hash(data: Data(verifier.utf8))).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
        guard let url = URL(string: address + "&code_challenge_method=S256&code_challenge=" + challenge), url.host == "accounts.google.com" else {
            return call.reject("url is not valid")
        }
        DispatchQueue.main.async {
            guard self.page == nil else { return call.reject("Google sign-in is already open", "BUSY") }
            let page = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { back, error in
                DispatchQueue.main.async {
                    self.page = nil
                    if let back { return call.resolve(["url": back.absoluteString]) }
                    let closed = (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin
                    call.reject("Google sign-in did not finish", closed ? "CANCELLED" : "FAILED")
                }
            }
            page.presentationContextProvider = self
            self.page = page
            if !page.start() {
                self.page = nil
                call.reject("Google sign-in could not open", "FAILED")
            }
        }
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    // MARK: "Save to Files"

    @objc func saveDocument(_ call: CAPPluginCall) {
        guard let text = call.getString("data"), let data = Data(base64Encoded: text) else { return call.reject("data is not valid") }
        let name = (call.getString("name") ?? "safri").replacingOccurrences(of: "/", with: "-")
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(name)
        do { try data.write(to: file, options: .atomic) } catch { return call.reject("The file could not be prepared. Try again.") }
        DispatchQueue.main.async {
            guard self.saving == nil else { return call.reject("A file is already being saved") }
            self.saving = call
            let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
            picker.delegate = self
            self.bridge?.viewController?.present(picker, animated: true)
        }
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { finish(saved: !urls.isEmpty) }
    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { finish(saved: false) }

    private func finish(saved: Bool) {
        saving?.resolve(["saved": saved])
        saving = nil
    }
}

class SafriViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(SafriPlugin())
    }
}
