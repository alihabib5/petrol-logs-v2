/* Platform: the one switch between the website and the phone app. The app sets window.SafriNative before this file runs
   (mobile/src/native.js). In a browser it is missing, and everything works as it always did. */
const Platform={
  n:typeof window!=="undefined"&&window.SafriNative||null,
  get native(){return !!this.n},
  get google(){return !this.n||this.n.google!==false},             /* the iPhone app has no Google sign-in yet, so nothing on screen may offer it */
  api(path){return(this.n?PETROL_CONFIG.APP_ORIGIN:"")+path}      /* the app is not on our website, so it needs the full address */
};
