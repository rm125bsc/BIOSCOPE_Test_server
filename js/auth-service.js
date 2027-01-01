import { signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { auth, db } from "./firebase-config.js";

export async function login(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return await fetchUserProfile(cred.user);
}

export async function logout() {
  await signOut(auth);
}

export function subscribeAuth(callback) {
  return onAuthStateChanged(auth, async (user) => {
    if (!user) {
      callback(null);
      return;
    }
    const profile = await fetchUserProfile(user);
    callback(profile);
  });
}

async function fetchUserProfile(user) {
  const ref = doc(db, "users", user.uid);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const data = snap.data();
    return {
      uid: user.uid,
      email: user.email,
      name: data.name || user.email,
      role: data.role || "user",
      rankLabel: data.rankLabel || "Officer",
      rankLevel: Number(data.rankLevel) || 1
    };
  }
  return {
    uid: user.uid,
    email: user.email,
    name: user.email,
    role: "user",
    rankLabel: "Officer",
    rankLevel: 1
  };
}
