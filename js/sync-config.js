// The Firebase project that sync uses. While this is null there is no sync: the
// More screen does not offer it and the app never loads Firebase or contacts it.
//
// To switch sync on, replace null with the "firebaseConfig" object from the
// Firebase console (Project settings → Your apps → Web app). These values identify
// the project; they are not secrets. What protects the data is the access rules
// set in the console. Steps and reasons: docs/data/sync.md.
export const FIREBASE_CONFIG = null;
