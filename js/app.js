import { subscribeAuth, login, logout } from "./auth-service.js";
import {
  subscribeMovies, subscribeBookings, subscribeUserNotifications,
  addMovie, removeMovie, seedSampleMovies,
  createBookingWithOverride, cancelBooking,
  markNotificationRead, deleteNotification
} from "./db-service.js";
import {
  MAX_PER_SHOW, TURNAROUND_BUFFER_MIN,
  getTodayISO, formatMilTime, makeEpochRange, formatEndDateTime,
  parseRuntimeMin, getBookingWindow, getSeatCount, isComingSoon,
  esc, fallbackPoster
} from "./utils.js";

let movies = [];
let bookings = [];
let notifications = [];
let currentUser = null;
let unsubNotifs = null;
let activeFilter = "all";
let bookingMovieId = null;
let selectedBookingMode = "new";

const getActiveBookings = () => bookings.filter(b => b.status === "confirmed");
const getSlotBookings = (date, time) => getActiveBookings().filter(b => b.date === date && b.time === time);

function getHallConflicts(date, startTime, candidateRuntimeMin) {
  const cand = makeEpochRange(date, startTime, candidateRuntimeMin, TURNAROUND_BUFFER_MIN);
  return getActiveBookings()
    .map(b => ({ booking: b, window: getBookingWindow(b) }))
    .filter(({ window: w }) => cand.startMs < w.endMs && cand.endMs > w.startMs);
}

function openModal(id) { document.getElementById(id).classList.add("open"); }
function closeModal(id) { document.getElementById(id).classList.remove("open"); }

function navigate(view) {
  if (view === "admin" && (!currentUser || currentUser.role !== "admin")) { openModal("loginModal"); return; }
  if (view === "user" && !currentUser) { openModal("loginModal"); return; }
  document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
  document.getElementById("view-" + view).classList.add("active");
  document.getElementById("heroSection").style.display = view === "home" ? "block" : "none";
  if (view === "home") renderMovies();
  if (view === "timeline") renderTimeline();
  if (view === "user") renderUserDash();
  if (view === "admin") renderAdmin();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderNav() {
  const nav = document.getElementById("navLinks");
  nav.innerHTML = "";

  const mkBtn = (label, cls, onClick) => {
    const b = document.createElement("button");
    b.className = cls;
    b.innerHTML = label;
    b.addEventListener("click", onClick);
    return b;
  };

  nav.appendChild(mkBtn("Movies", "btn btn-sm", () => navigate("home")));
  nav.appendChild(mkBtn(`Timeline (${getActiveBookings().length})`, "btn btn-sm", () => navigate("timeline")));

  if (!currentUser) {
    nav.appendChild(mkBtn("Login", "btn btn-primary btn-sm", () => openModal("loginModal")));
  } else if (currentUser.role === "admin") {
    nav.appendChild(mkBtn("Admin Panel", "btn btn-gold btn-sm", () => navigate("admin")));
    nav.appendChild(mkBtn("Logout", "btn btn-sm", () => logout()));
  } else {
    const unread = notifications.filter(n => !n.read).length;
    const badge = unread ? ` <span style="background:var(--accent);color:#fff;padding:1px 6px;border-radius:999px;font-size:0.68rem;">${unread}</span>` : "";
    nav.appendChild(mkBtn(`${esc(currentUser.name)}${badge}`, "btn btn-sm", () => navigate("user")));
    nav.appendChild(mkBtn("Logout", "btn btn-sm", () => logout()));
  }
}

function renderMovies() {
  const q = (document.getElementById("homeSearch").value || "").toLowerCase();
  const list = movies.filter(m => {
    if (q && !String(m.title || "").toLowerCase().includes(q) && !String(m.genre || "").toLowerCase().includes(q)) return false;
    if (activeFilter === "hall") return !m.isOtt;
    if (activeFilter === "ott") return m.isOtt;
    if (activeFilter === "soon") return isComingSoon(m);
    return true;
  });

  const grid = document.getElementById("movieGrid");
  if (!list.length) {
    grid.innerHTML = `<div style="grid-column:1/-1; color:var(--muted); padding:32px; text-align:center;">No movies found.</div>`;
    return;
  }

  grid.innerHTML = list.map(m => {
    const badge = m.isOtt
      ? `<div class="badge-tl badge-ott">OTT Movie</div>`
      : isComingSoon(m)
        ? `<div class="badge-tl badge-soon">Coming Soon</div>`
        : `<div class="badge-tl badge-hall">Hall Release</div>`;
    const poster = m.poster || fallbackPoster(m.title, m.isOtt);
    return `
      <div class="card">
        <div class="poster-box">
          <img src="${esc(poster)}" alt="${esc(m.title)}" data-title="${esc(m.title)}" data-ott="${Boolean(m.isOtt)}" />
          ${badge}
          <div class="badge-br"><span>★</span> ${esc(m.rating || "N/A")}</div>
        </div>
        <div class="card-body">
          <div class="card-title">${esc(m.title)}</div>
          <div class="card-meta">${esc(m.genre)} • ${esc(m.releaseDate || "TBA")}</div>
          <div class="card-actions">
            <button class="btn btn-primary btn-sm btn-full book-btn" data-id="${m.id}">Book Show</button>
          </div>
        </div>
      </div>
    `;
  }).join("");

  grid.querySelectorAll("img").forEach(img => {
    img.addEventListener("error", () => {
      img.src = fallbackPoster(img.dataset.title, img.dataset.ott === "true");
    }, { once: true });
  });

  grid.querySelectorAll(".book-btn").forEach(btn => {
    btn.addEventListener("click", () => tryBookMovie(btn.dataset.id));
  });
}

function tryBookMovie(movieId) {
  if (!currentUser) { alert("Please log in to book a show."); openModal("loginModal"); return; }
  const m = movies.find(x => x.id === movieId);
  if (!m) return;
  bookingMovieId = movieId;
  document.getElementById("bkTitle").textContent = m.title;
  document.getElementById("bkMeta").textContent = `${m.isOtt ? "OTT Movie" : (isComingSoon(m) ? "Coming Soon (≤45 days)" : "Hall Release")} • ${m.genre} • ${m.runtime || "TBA"}`;
  if (!document.getElementById("bkDate").value) {
    document.getElementById("bkDate").value = getTodayISO();
  }
  const curDate = document.getElementById("bkDate").value;
  selectedBookingMode = getActiveBookings().some(b => b.date === curDate && b.movieId === movieId) ? "join" : "new";
  document.getElementById("bkComment").value = "";
  updateBookingPreview();
  openModal("bookModal");
}

function renderSameMovieJoinOptions(date) {
  const box = document.getElementById("joinSameMovieBox");
  const slotsEl = document.getElementById("joinSlotsList");
  const sameSlots = getActiveBookings().filter(b => b.date === date && b.movieId === bookingMovieId);
  if (!sameSlots.length) {
    box.style.display = "none";
    selectedBookingMode = "new";
    return;
  }
  box.style.display = "block";
  const uniqueTimes = [...new Set(sameSlots.map(b => b.time))];
  slotsEl.innerHTML = "";
  uniqueTimes.forEach(t => {
    const seatsUsed = getSeatCount(getSlotBookings(date, t));
    const active = selectedBookingMode === "join" && document.getElementById("bkTime").value === t;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `btn btn-sm ${active ? "btn-primary" : ""}`;
    btn.textContent = `Join ${formatMilTime(t)} (${seatsUsed}/${MAX_PER_SHOW} seats)`;
    btn.addEventListener("click", () => {
      selectedBookingMode = "join";
      document.getElementById("bkTime").value = t;
      updateBookingPreview();
    });
    slotsEl.appendChild(btn);
  });
}

function updateBookingPreview() {
  const date = document.getElementById("bkDate").value;
  const time = document.getElementById("bkTime").value;
  const seatsReq = Math.max(1, Math.min(MAX_PER_SHOW, Number(document.getElementById("bkSeats").value) || 1));
  const alertBox = document.getElementById("bkAlert");
  const inspectBox = document.getElementById("overrideInspectBox");
  const inspectSummary = document.getElementById("overrideInspectSummary");
  const inspectList = document.getElementById("overrideInspectList");
  const btn = document.getElementById("bkSubmitBtn");
  const movie = movies.find(x => x.id === bookingMovieId);
  if (!movie) return;

  const runtimeMin = parseRuntimeMin(movie);
  inspectBox.style.display = "none";
  renderSameMovieJoinOptions(date);

  const sameSlot = getSlotBookings(date, time).filter(b => b.movieId === bookingMovieId);
  const isJoiningExisting = selectedBookingMode === "join" && sameSlot.length > 0;

  alertBox.style.display = "block";
  if (isJoiningExisting) {
    const usedSeats = getSeatCount(sameSlot);
    const remaining = MAX_PER_SHOW - usedSeats;
    if (usedSeats + seatsReq > MAX_PER_SHOW) {
      alertBox.className = "alert-box alert-err";
      alertBox.textContent = `Not enough seats: requesting ${seatsReq}, but only ${Math.max(0, remaining)}/${MAX_PER_SHOW} remain for "${movie.title}" at ${formatMilTime(time)}.`;
      btn.disabled = true;
    } else {
      alertBox.className = "alert-box alert-ok";
      alertBox.textContent = `Joining "${movie.title}" on ${date} at ${formatMilTime(time)} (${usedSeats + seatsReq}/${MAX_PER_SHOW} seats).`;
      btn.disabled = false;
      btn.textContent = `Join Show (${seatsReq} Seat${seatsReq > 1 ? "s" : ""})`;
    }
  } else {
    const conflicts = getHallConflicts(date, time, runtimeMin);
    if (conflicts.length) {
      conflicts.sort((a, b) => b.booking.rankLevel - a.booking.rankLevel);
      const b = conflicts[0].booking;
      const w = conflicts[0].window;
      const conflictBookings = conflicts.map(c => c.booking);
      const highestRank = Math.max(...conflictBookings.map(x => x.rankLevel));
      const baseMsg = `Hall unavailable: "${b.movieTitle}" (${w.runtimeMin}m + ${w.bufferMin}m buffer) runs from ${b.date} ${formatMilTime(b.time)} until ${formatEndDateTime(w.endMs)}.`;

      if (currentUser.rankLevel > highestRank || currentUser.role === "admin") {
        alertBox.className = "alert-box alert-warn";
        alertBox.textContent = `${baseMsg} As a senior officer, review the affected bookings below before overriding.`;
        inspectBox.style.display = "block";
        inspectSummary.innerHTML = `<strong>${conflictBookings.length}</strong> active booking(s) • <strong>${getSeatCount(conflictBookings)} / ${MAX_PER_SHOW}</strong> seat(s) will be marked <strong>overridden</strong>:`;
        inspectList.innerHTML = conflictBookings.map(cb => `
          <div class="override-item">
            <div><strong>${esc(cb.officerName)}</strong> (${esc(cb.rankLabel)}) • <strong>${Number(cb.seats) || 1} seat(s)</strong> • ${esc(cb.movieTitle)} at ${cb.date} ${formatMilTime(cb.time)}</div>
            <div style="color:#fde68a; margin-top:2px;">Comment: ${cb.comment ? esc(cb.comment) : "No comment provided"}</div>
          </div>
        `).join("");
        btn.disabled = false;
        btn.textContent = `Override & Book (${seatsReq} Seat${seatsReq > 1 ? "s" : ""})`;
      } else {
        alertBox.className = "alert-box alert-err";
        alertBox.textContent = `${baseMsg} Only a senior officer can override.`;
        btn.disabled = true;
      }
    } else {
      const cand = makeEpochRange(date, time, runtimeMin, TURNAROUND_BUFFER_MIN);
      alertBox.className = "alert-box alert-ok";
      alertBox.textContent = `Hall available (${runtimeMin}m + ${TURNAROUND_BUFFER_MIN}m buffer; blocked until ${formatEndDateTime(cand.endMs)}).`;
      btn.disabled = false;
      btn.textContent = `Confirm Booking (${seatsReq} Seat${seatsReq > 1 ? "s" : ""})`;
    }
  }

  const activeList = getActiveBookings().sort((a, b) => getBookingWindow(a).startMs - getBookingWindow(b).startMs);
  document.getElementById("bkSlotPreview").innerHTML = activeList.length
    ? activeList.map(b => {
        const w = getBookingWindow(b);
        return `<div class="slot-row">
          <strong>${esc(b.date)} ${formatMilTime(b.time)}</strong> — ${esc(b.movieTitle)} (${w.runtimeMin}m + ${w.bufferMin}m → blocked until <strong>${formatEndDateTime(w.endMs)}</strong>) • ${esc(b.officerName)} • <strong>${Number(b.seats) || 1} seat(s)</strong>
          ${b.comment ? `<div style="color:#fde68a; font-size:0.72rem;">Note: ${esc(b.comment)}</div>` : ""}
        </div>`;
      }).join("")
    : `<span style="color:var(--muted);">No active bookings yet.</span>`;
}

function renderTimeline() {
  const box = document.getElementById("timelineContainer");
  const active = getActiveBookings().sort((a, b) => getBookingWindow(a).startMs - getBookingWindow(b).startMs || b.rankLevel - a.rankLevel);
  if (!active.length) {
    box.innerHTML = `<div style="color:var(--muted); padding:20px 0;">No active shows booked yet.</div>`;
    return;
  }
  box.innerHTML = active.map(b => {
    const usedSeats = getSeatCount(getSlotBookings(b.date, b.time));
    const w = getBookingWindow(b);
    return `
      <div class="timeline-item ${b.rankLevel >= 7 ? "senior" : ""}">
        <div>
          <div style="font-size:0.95rem; font-weight:700;">
            ${esc(b.movieTitle)}
            <span style="color:var(--muted); font-weight:500;"> • ${esc(b.date)} at ${formatMilTime(b.time)} (blocked until ${formatEndDateTime(w.endMs)})</span>
          </div>
          <div style="margin-top:4px; font-size:0.8rem; color:#cdd3de;">
            Booked by <strong>${esc(b.officerName)}</strong>
            <span class="rank-tag ${b.rankLevel >= 7 ? "senior" : ""}">${esc(b.rankLabel)} (P${b.rankLevel})</span>
            • <strong>${Number(b.seats) || 1} seat(s)</strong>
          </div>
          ${b.comment ? `<div class="family-note">Comment: ${esc(b.comment)}</div>` : ""}
          ${b.overridden ? `<div style="margin-top:4px; font-size:0.72rem; color:#f59e0b;">⚡ Overrode: ${esc(b.overridden)}</div>` : ""}
        </div>
        <div style="text-align:right;">
          <span class="cap-pill ${usedSeats >= MAX_PER_SHOW ? "full" : ""}">${usedSeats} / ${MAX_PER_SHOW} Seats</span>
          <div style="font-size:0.7rem; color:var(--muted); margin-top:5px;">${esc(b.createdAtLabel || "")}</div>
        </div>
      </div>
    `;
  }).join("");
}

function renderUserDash() {
  if (!currentUser) return;
  document.getElementById("userDashTitle").textContent = `${currentUser.name} (${currentUser.rankLabel})`;
  document.getElementById("userDashSub").textContent = `Priority Level: ${currentUser.rankLevel} • Your active bookings and notifications.`;

  const nBox = document.getElementById("userNotifsBox");
  nBox.innerHTML = notifications.map(n => `
    <div class="notif-card">
      <div class="notif-head">✉ Notification • ${esc(n.sentAt)}</div>
      <div class="notif-body">
        Your booking for <strong>${esc(n.movieTitle)}</strong> (${n.seats} seat(s)) on <strong>${esc(n.oldDate)}</strong> at <strong>${formatMilTime(n.oldTime)}</strong> was overridden by <strong>${esc(n.overriddenBy)}</strong> (${esc(n.newMovieTitle)} at ${formatMilTime(n.newTime)}).
      </div>
      <div class="join-actions">
        <button class="btn btn-gold btn-sm notif-resched" data-nid="${n.id}" data-mid="${n.movieId}" data-seats="${n.seats}">Choose Another Slot</button>
        <button class="btn btn-sm notif-dismiss" data-nid="${n.id}">Dismiss</button>
      </div>
    </div>
  `).join("");

  nBox.querySelectorAll(".notif-resched").forEach(btn => {
    btn.addEventListener("click", async () => {
      await markNotificationRead(btn.dataset.nid);
      tryBookMovie(btn.dataset.mid);
      document.getElementById("bkSeats").value = btn.dataset.seats;
      updateBookingPreview();
    });
  });
  nBox.querySelectorAll(".notif-dismiss").forEach(btn => {
    btn.addEventListener("click", () => deleteNotification(btn.dataset.nid));
  });

  const mine = bookings
    .filter(b => b.officerUid === currentUser.uid)
    .sort((a, b) => getBookingWindow(b).startMs - getBookingWindow(a).startMs);
  const bList = document.getElementById("userBookingsList");
  if (!mine.length) {
    bList.innerHTML = `<div style="color:var(--muted); padding:14px 0;">You have no bookings yet.</div>`;
    return;
  }
  bList.innerHTML = mine.map(b => `
    <div class="timeline-item ${b.rankLevel >= 7 ? "senior" : ""}" style="${b.status !== "confirmed" ? "opacity:0.6;" : ""}">
      <div>
        <strong>${esc(b.movieTitle)}</strong> — ${esc(b.date)} at ${formatMilTime(b.time)} • <strong>${Number(b.seats) || 1} seat(s)</strong>
        <span class="status-tag status-${b.status}">${esc(b.status)}</span>
        ${b.comment ? `<div class="family-note">${esc(b.comment)}</div>` : ""}
        ${b.updatedBy ? `<div style="font-size:0.72rem; color:var(--muted); margin-top:3px;">Updated by ${esc(b.updatedBy)} at ${esc(b.updatedAt)}</div>` : ""}
      </div>
      ${b.status === "confirmed" ? `<button class="btn btn-sm cancel-bk" data-id="${b.id}">Cancel</button>` : ""}
    </div>
  `).join("");

  bList.querySelectorAll(".cancel-bk").forEach(btn => {
    btn.addEventListener("click", () => cancelBooking(btn.dataset.id, `${currentUser.name} (${currentUser.rankLabel})`));
  });
}

function renderAdmin() {
  document.getElementById("stTotal").textContent = movies.length;
  document.getElementById("stHall").textContent = movies.filter(m => !m.isOtt).length;
  document.getElementById("stOtt").textContent = movies.filter(m => m.isOtt).length;
  document.getElementById("stActiveBookings").textContent = getActiveBookings().length;
  document.getElementById("stAuditTotal").textContent = bookings.length;

  const mTable = document.getElementById("adminMovieTable");
  mTable.innerHTML = movies.map(m => `
    <div class="admin-row">
      <div>
        <strong>${esc(m.title)}</strong>
        <span style="color:var(--muted); font-size:0.78rem;"> • ${esc(m.genre)} • ${esc(m.releaseDate || "TBA")}</span>
        ${m.isOtt ? `<span class="rank-tag" style="background:rgba(20,184,166,0.2); color:#5eead4;">OTT</span>` : ""}
        ${isComingSoon(m) ? `<span class="rank-tag senior">Coming Soon ≤45d</span>` : ""}
      </div>
      <button class="btn btn-sm del-movie" data-id="${m.id}">Remove</button>
    </div>
  `).join("");
  mTable.querySelectorAll(".del-movie").forEach(btn => {
    btn.addEventListener("click", () => removeMovie(btn.dataset.id));
  });

  const sorted = [...bookings].sort((a, b) => getBookingWindow(b).startMs - getBookingWindow(a).startMs);
  const bTable = document.getElementById("adminBookingsTable");
  bTable.innerHTML = sorted.length ? sorted.map(b => `
    <div class="admin-row" style="${b.status !== "confirmed" ? "opacity:0.65;" : ""}">
      <div>
        <strong>${esc(b.movieTitle)}</strong> (${esc(b.date)} ${formatMilTime(b.time)}) — ${esc(b.officerName)} [${esc(b.rankLabel)}] • <strong>${Number(b.seats) || 1} seat(s)</strong>
        <span class="status-tag status-${b.status}">${esc(b.status)}</span>
        ${b.comment ? `<span style="color:#fde68a; font-size:0.76rem;"> • "${esc(b.comment)}"</span>` : ""}
        ${b.updatedBy ? `<div style="font-size:0.72rem; color:var(--muted); margin-top:2px;">${esc(b.status)} by ${esc(b.updatedBy)} at ${esc(b.updatedAt)}</div>` : ""}
      </div>
      ${b.status === "confirmed" ? `<button class="btn btn-sm cancel-bk" data-id="${b.id}">Cancel</button>` : ""}
    </div>
  `).join("") : `<div style="color:var(--muted); font-size:0.84rem;">No bookings yet.</div>`;

  bTable.querySelectorAll(".cancel-bk").forEach(btn => {
    btn.addEventListener("click", () => cancelBooking(btn.dataset.id, `${currentUser.name} (${currentUser.rankLabel})`));
  });
}

// Event Wiring
document.getElementById("brandHomeBtn").addEventListener("click", () => navigate("home"));
document.getElementById("heroTimelineBtn").addEventListener("click", () => navigate("timeline"));
document.getElementById("heroLoginBtn").addEventListener("click", () => openModal("loginModal"));
document.getElementById("timelineBackBtn").addEventListener("click", () => navigate("home"));
document.getElementById("userBrowseBtn").addEventListener("click", () => navigate("home"));
document.querySelectorAll("[data-close]").forEach(btn => {
  btn.addEventListener("click", () => closeModal(btn.dataset.close));
});

document.querySelectorAll("#filterTabs .tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll("#filterTabs .tab").forEach(t => t.classList.remove("active"));
    tab.classList.add("active");
    activeFilter = tab.dataset.filter;
    renderMovies();
  });
});
document.getElementById("homeSearch").addEventListener("input", renderMovies);

document.getElementById("loginSubmitBtn").addEventListener("click", async () => {
  const email = document.getElementById("loginEmail").value.trim();
  const pass = document.getElementById("loginPass").value;
  const err = document.getElementById("loginError");
  err.style.display = "none";
  try {
    const profile = await login(email, pass);
    closeModal("loginModal");
    if (profile.role === "admin") navigate("admin");
    else navigate("user");
  } catch (e) {
    err.style.display = "block";
    err.textContent = e.message || "Sign-in failed.";
  }
});

document.getElementById("modeJoinBtn").addEventListener("click", () => {
  const date = document.getElementById("bkDate").value;
  const sameSlots = getActiveBookings().filter(b => b.date === date && b.movieId === bookingMovieId);
  if (sameSlots.length) {
    selectedBookingMode = "join";
    document.getElementById("bkTime").value = sameSlots[0].time;
  }
  updateBookingPreview();
});
document.getElementById("modeNewBtn").addEventListener("click", () => { selectedBookingMode = "new"; updateBookingPreview(); });
document.getElementById("bkDate").addEventListener("change", updateBookingPreview);
document.getElementById("bkTime").addEventListener("change", updateBookingPreview);
document.getElementById("bkSeats").addEventListener("input", updateBookingPreview);

document.getElementById("bkSubmitBtn").addEventListener("click", async () => {
  if (!currentUser || !bookingMovieId) return;
  const m = movies.find(x => x.id === bookingMovieId);
  const date = document.getElementById("bkDate").value;
  const time = document.getElementById("bkTime").value;
  const comment = document.getElementById("bkComment").value.trim();
  const seatsReq = Math.max(1, Math.min(MAX_PER_SHOW, Number(document.getElementById("bkSeats").value) || 1));
  if (!date || !time || !m) return;

  const runtimeMin = parseRuntimeMin(m);
  const cand = makeEpochRange(date, time, runtimeMin, TURNAROUND_BUFFER_MIN);
  const sameSlot = getSlotBookings(date, time).filter(b => b.movieId === m.id);
  const isJoiningExisting = selectedBookingMode === "join" && sameSlot.length > 0;
  let conflictBookings = [];
  let overridden = null;

  if (isJoiningExisting) {
    if (getSeatCount(sameSlot) + seatsReq > MAX_PER_SHOW) {
      alert("Not enough seats remaining.");
      return;
    }
  } else {
    const conflicts = getHallConflicts(date, time, runtimeMin);
    if (conflicts.length) {
      conflictBookings = conflicts.map(c => c.booking);
      const highestRank = Math.max(...conflictBookings.map(x => x.rankLevel));
      if (currentUser.rankLevel <= highestRank && currentUser.role !== "admin") {
        alert("Only a senior officer can override this showtime.");
        return;
      }
      overridden = conflictBookings.map(x => `${x.officerName} (${Number(x.seats) || 1} seats) — ${x.movieTitle}`).join("; ");
    }
  }

  try {
    await createBookingWithOverride({
      movieId: m.id,
      movieTitle: m.title,
      date,
      time,
      runtimeMin,
      bufferMin: TURNAROUND_BUFFER_MIN,
      startMs: cand.startMs,
      endMs: cand.endMs,
      seats: seatsReq,
      officerUid: currentUser.uid,
      officerEmail: currentUser.email,
      officerName: currentUser.name,
      rankLabel: currentUser.rankLabel,
      rankLevel: currentUser.rankLevel,
      comment,
      overridden
    }, conflictBookings, `${currentUser.name} (${currentUser.rankLabel})`);
    closeModal("bookModal");
    navigate("timeline");
  } catch (e) {
    alert("Could not save booking: " + (e.message || e));
  }
});

document.getElementById("addMovieBtn").addEventListener("click", async () => {
  const title = document.getElementById("mTitle").value.trim();
  if (!title) { alert("Movie title is required."); return; }
  await addMovie({
    title,
    genre: document.getElementById("mGenre").value.trim() || "Drama",
    releaseDate: document.getElementById("mRelease").value || getTodayISO(),
    rating: document.getElementById("mRating").value.trim() || "N/A",
    runtime: document.getElementById("mRuntime").value.trim() || "120 min",
    runtimeMin: Number((document.getElementById("mRuntime").value.match(/(\d+)/) || [0, 120])[1]) || 120,
    poster: document.getElementById("mPoster").value.trim(),
    plot: document.getElementById("mPlot").value.trim(),
    isOtt: document.getElementById("mIsOtt").checked
  });
  ["mTitle","mGenre","mRelease","mRating","mRuntime","mPoster","mPlot"].forEach(id => document.getElementById(id).value = "");
  document.getElementById("mIsOtt").checked = false;
  alert(`Added "${title}".`);
});

document.getElementById("seedMoviesBtn").addEventListener("click", async () => {
  await seedSampleMovies();
  alert("Sample movies added to Firestore.");
});

document.getElementById("fetchOmdbBtn").addEventListener("click", async () => {
  const q = document.getElementById("omdbQuery").value.trim();
  const key = document.getElementById("omdbKeyInput").value.trim();
  if (!q || !key) { alert("Enter a movie title and your OMDb API key."); return; }
  try {
    const res = await fetch(`https://www.omdbapi.com/?apikey=${encodeURIComponent(key)}&t=${encodeURIComponent(q)}`);
    const data = await res.json();
    if (data.Response !== "True") { alert(data.Error || "Movie not found."); return; }
    document.getElementById("mTitle").value = data.Title || q;
    document.getElementById("mGenre").value = data.Genre || "";
    document.getElementById("mRating").value = data.imdbRating || "";
    document.getElementById("mRuntime").value = data.Runtime || "";
    document.getElementById("mPoster").value = data.Poster && data.Poster !== "N/A" ? data.Poster : "";
    document.getElementById("mPlot").value = data.Plot && data.Plot !== "N/A" ? data.Plot : "";
    if (data.Released && data.Released !== "N/A") {
      const d = new Date(data.Released);
      if (!Number.isNaN(d.getTime())) document.getElementById("mRelease").value = d.toISOString().split("T")[0];
    }
  } catch (e) {
    alert("Could not reach OMDb API.");
  }
});

// Live Firestore Subscriptions
subscribeMovies(list => {
  movies = list;
  renderMovies();
  if (currentUser?.role === "admin") renderAdmin();
});

subscribeBookings(list => {
  bookings = list;
  renderNav();
  renderTimeline();
  if (currentUser?.role === "admin") renderAdmin();
  if (currentUser && currentUser.role !== "admin") renderUserDash();
});

subscribeAuth(user => {
  currentUser = user;
  if (unsubNotifs) { unsubNotifs(); unsubNotifs = null; }
  if (user) {
    unsubNotifs = subscribeUserNotifications(user.uid, list => {
      notifications = list;
      renderNav();
      renderUserDash();
    });
  } else {
    notifications = [];
  }
  renderNav();
  if (!user) navigate("home");
});
