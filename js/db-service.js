import {
  collection, addDoc, deleteDoc, doc, updateDoc, writeBatch,
  onSnapshot, query, orderBy, where, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "./firebase-config.js";

export function subscribeMovies(callback) {
  const q = query(collection(db, "movies"), orderBy("createdAt", "desc"));
  return onSnapshot(q, (snap) => {
    const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    callback(list);
  });
}

export function subscribeBookings(callback) {
  const q = query(collection(db, "bookings"), orderBy("startMs", "asc"));
  return onSnapshot(q, (snap) => {
    const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    callback(list);
  });
}

export function subscribeUserNotifications(uid, callback) {
  const q = query(
    collection(db, "notifications"),
    where("toUid", "==", uid),
    orderBy("createdAt", "desc")
  );
  return onSnapshot(q, (snap) => {
    const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    callback(list);
  });
}

export async function addMovie(movieData) {
  return await addDoc(collection(db, "movies"), {
    ...movieData,
    createdAt: serverTimestamp()
  });
}

export async function removeMovie(movieId) {
  return await deleteDoc(doc(db, "movies", movieId));
}

export async function seedSampleMovies() {
  const samples = [
    { title: "Avengers: Doomsday", genre: "Sci-Fi, Action", releaseDate: "2026-12-18", rating: "8.8", runtime: "180 min", runtimeMin: 180, isOtt: false, poster: "", plot: "Earth's mightiest heroes face their greatest multiversal threat yet." },
    { title: "Dune: Part Three", genre: "Sci-Fi, Drama", releaseDate: "2026-12-18", rating: "8.6", runtime: "162 min", runtimeMin: 162, isOtt: false, poster: "", plot: "Paul Atreides confronts the consequences of his rule across Arrakis." },
    { title: "Project Hail Mary", genre: "Sci-Fi, Thriller", releaseDate: "2026-03-20", rating: "8.2", runtime: "120 min", runtimeMin: 120, isOtt: false, poster: "", plot: "A lone astronaut awakens on a mission to save humanity." },
    { title: "The Rip", genre: "Action, Crime", releaseDate: "2026-06-15", rating: "7.5", runtime: "118 min", runtimeMin: 118, isOtt: true, poster: "", plot: "A Miami police unit uncovers a massive hidden stash." }
  ];
  const batch = writeBatch(db);
  for (const m of samples) {
    const ref = doc(collection(db, "movies"));
    batch.set(ref, { ...m, createdAt: serverTimestamp() });
  }
  await batch.commit();
}

export async function createBookingWithOverride(newBooking, conflictBookings, actorLabel) {
  const batch = writeBatch(db);
  const nowStr = new Date().toLocaleString();

  // Soft-delete overridden bookings + send in-app notifications
  for (const cb of conflictBookings) {
    batch.update(doc(db, "bookings", cb.id), {
      status: "overridden",
      updatedBy: actorLabel,
      updatedAt: nowStr
    });
    const notifRef = doc(collection(db, "notifications"));
    batch.set(notifRef, {
      toUid: cb.officerUid,
      toEmail: cb.officerEmail,
      movieId: cb.movieId,
      movieTitle: cb.movieTitle,
      seats: Number(cb.seats) || 1,
      oldDate: cb.date,
      oldTime: cb.time,
      overriddenBy: actorLabel,
      newMovieTitle: newBooking.movieTitle,
      newDate: newBooking.date,
      newTime: newBooking.time,
      sentAt: nowStr,
      read: false,
      createdAt: serverTimestamp()
    });
  }

  const bookingRef = doc(collection(db, "bookings"));
  batch.set(bookingRef, {
    ...newBooking,
    status: "confirmed",
    createdAt: serverTimestamp(),
    createdAtLabel: nowStr,
    updatedBy: null,
    updatedAt: null
  });

  await batch.commit();
}

export async function cancelBooking(bookingId, actorLabel) {
  await updateDoc(doc(db, "bookings", bookingId), {
    status: "cancelled",
    updatedBy: actorLabel,
    updatedAt: new Date().toLocaleString()
  });
}

export async function markNotificationRead(notifId) {
  await updateDoc(doc(db, "notifications", notifId), { read: true });
}

export async function deleteNotification(notifId) {
  await deleteDoc(doc(db, "notifications", notifId));
}
