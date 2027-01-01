import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAdyqWe3DxJXZ_S2_zTEIkFNJeocmV-LtA",
  authDomain: "bioscope-bd6af.firebaseapp.com",
  projectId: "bioscope-bd6af",
  storageBucket: "bioscope-bd6af.firebasestorage.app",
  messagingSenderId: "552739369850",
  appId: "1:552739369850:web:168bcba11c7f5045d31cc3",
  measurementId: "G-XD16N9R17B"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
