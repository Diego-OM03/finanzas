import { initializeApp } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/12.11.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDXBMWIYoEQYx356pDn6yeqPTiLCQ2GEY0",
  authDomain: "transacciones-89d6d.firebaseapp.com",
  projectId: "transacciones-89d6d",
  storageBucket: "transacciones-89d6d.firebasestorage.app",
  messagingSenderId: "435983933265",
  appId: "1:435983933265:web:f9ff056d2525e141f2bd70"
};

const app = initializeApp(firebaseConfig);

// 🔥 AQUÍ ESTÁ LO IMPORTANTE
export const db = getFirestore(app);