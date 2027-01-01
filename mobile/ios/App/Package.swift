// swift-tools-version: 6.0
// For xtool only (xtool.yml). Xcode uses App.xcodeproj; both build the same files in App/.
import PackageDescription

let package = Package(
    name: "Safri",
    platforms: [.iOS(.v16)],
    products: [.library(name: "Safri", targets: ["Safri"])],
    dependencies: [.package(path: "CapApp-SPM")],
    targets: [
        .target(
            name: "Safri",
            dependencies: [.product(name: "CapApp-SPM", package: "CapApp-SPM")],
            path: "App",
            exclude: ["Assets.xcassets", "Info.plist", "PrivacyInfo.xcprivacy", "capacitor.config.json", "config.xml", "public"],
            swiftSettings: [.swiftLanguageMode(.v5)]
        )
    ]
)
