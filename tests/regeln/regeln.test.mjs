// Prüft die echten Firestore-Regeln aus der README im offiziellen Emulator: je Rolle, was erlaubt und was verboten sein muss
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { readFileSync } from "node:fs";
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where } from "firebase/firestore";
const ADMIN = "ahg4hJgbbcflgWxyerVdW7O0vvO2";
const env = await initializeTestEnvironment({ projectId: "ballonflugbuch-test", firestore: { rules: readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8"), host: "127.0.0.1", port: 8085 } });
const log = []; const ok = (c, t) => log.push((c ? "OK   " : "FEHLER ") + t);
const darf = async (p, t) => { try { await assertSucceeds(p); ok(true, "erlaubt: " + t); } catch (e) { ok(false, "sollte erlaubt sein: " + t + " – " + e.message.split("\n")[0]); } };
const nicht = async (p, t) => { try { await assertFails(p); ok(true, "verboten: " + t); } catch (e) { ok(false, "SICHERHEITSLÜCKE, sollte verboten sein: " + t); } };
const jetzt = Date.now(), H = 36e5;
const liveDoc = (uid, o = {}) => ({ uid, pilot: "Anna", ballon: "OE-ZAB", start: jetzt, ablauf: jetzt + 12 * H, zeit: jetzt, posZeit: jetzt, lat: 47.1, lng: 15.4, hoehe: 500, speed: 3, kurs: 90, genauigkeit: 5, spur: [47.1, 15.4], status: "fahrt", landung: null, ...o });
const TOK = "abcdefghijkmnpqrstuvwxyz", TOK2 = "zyxwvutsrqpnmkjihgfedcba";
// Ausgangsdaten ohne Regeln anlegen
await env.withSecurityRulesDisabled(async c => { const db = c.firestore();
  await setDoc(doc(db, "freigaben/frei"), { email: "frei@x.at", zeit: jetzt });
  await setDoc(doc(db, "users/frei"), { stammdaten: {} }); await setDoc(doc(db, "users/frei/fluege/f1"), { a: 1 });
  await setDoc(doc(db, "users/anderer"), { geheim: 1 });
  await setDoc(doc(db, "anfragen/wartet"), { email: "wartet@x.at", zeit: jetzt });
  await setDoc(doc(db, "live/" + TOK), liveDoc("frei"));
  await setDoc(doc(db, "live/" + TOK2), liveDoc("frei", { ablauf: jetzt - 1000 }));
  await setDoc(doc(db, "fehler/e1"), { uid: "frei", msg: "x" }); await setDoc(doc(db, "rueckmeldungen/r1"), { uid: "frei", text: "x" });
});
const gast = env.unauthenticatedContext().firestore();
const unbest = env.authenticatedContext("unbest", { email: "unbest@x.at", email_verified: false }).firestore();
const wartet = env.authenticatedContext("wartet", { email: "wartet@x.at", email_verified: true }).firestore();
const frei = env.authenticatedContext("frei", { email: "frei@x.at", email_verified: true }).firestore();
const freiUnbest = env.authenticatedContext("frei", { email: "frei@x.at", email_verified: false }).firestore();
const admin = env.authenticatedContext(ADMIN, { email: "tank@live.at", email_verified: true }).firestore();

// ---- Nicht angemeldet ----
await nicht(getDoc(doc(gast, "users/frei")), "Gast liest Flugbuch-Daten");
await nicht(getDocs(collection(gast, "anfragen")), "Gast liest Anfragen (E-Mail-Adressen)");
await nicht(getDocs(collection(gast, "freigaben")), "Gast liest Freigaben");
await nicht(getDocs(collection(gast, "fehler")), "Gast liest Fehlerprotokoll");
await nicht(getDocs(collection(gast, "rueckmeldungen")), "Gast liest Rückmeldungen");
await darf(getDoc(doc(gast, "live/" + TOK)), "Gast öffnet gültigen Verfolger-Link");
await nicht(getDoc(doc(gast, "live/" + TOK2)), "Gast öffnet abgelaufenen Verfolger-Link");
await nicht(getDocs(collection(gast, "live")), "Gast listet alle Verfolger-Links");
await nicht(setDoc(doc(gast, "live/" + "g".repeat(24)), liveDoc("x")), "Gast legt Verfolger-Link an");
await nicht(setDoc(doc(gast, "anfragen/x"), { email: "x@x.at", zeit: jetzt }), "Gast stellt Anfrage");
// ---- Angemeldet, E-Mail nicht bestätigt ----
await nicht(setDoc(doc(unbest, "anfragen/unbest"), { email: "unbest@x.at", zeit: jetzt }), "Unbestätigte E-Mail stellt Anfrage");
await nicht(getDoc(doc(freiUnbest, "users/frei")), "Freigeschaltet, aber E-Mail (z. B. nach Wechsel) unbestätigt: liest Daten");
// ---- Bestätigt, wartet auf Freischaltung ----
await darf(setDoc(doc(wartet, "anfragen/wartet"), { email: "wartet@x.at", zeit: jetzt }), "Wartender stellt eigene Anfrage");
await nicht(setDoc(doc(wartet, "anfragen/wartet"), { email: "fremd@x.at", zeit: jetzt }), "Anfrage mit fremder E-Mail-Adresse");
await nicht(setDoc(doc(wartet, "anfragen/fremd"), { email: "wartet@x.at", zeit: jetzt }), "Anfrage im Namen eines anderen Kontos");
await nicht(setDoc(doc(wartet, "anfragen/wartet"), { email: "wartet@x.at", zeit: jetzt, admin: true }), "Anfrage mit Zusatzfeldern");
await nicht(setDoc(doc(wartet, "freigaben/wartet"), { email: "wartet@x.at" }), "Wartender schaltet sich selbst frei");
await nicht(setDoc(doc(wartet, "users/wartet"), { a: 1 }), "Wartender schreibt in die Cloud");
await nicht(getDocs(collection(wartet, "anfragen")), "Wartender liest alle Anfragen");
await nicht(setDoc(doc(wartet, "live/" + "w".repeat(24)), liveDoc("wartet")), "Wartender legt Verfolger-Link an");
await nicht(setDoc(doc(wartet, "rueckmeldungen/r9"), { uid: "wartet", email: "wartet@x.at", text: "x", zeit: jetzt, version: "", geraet: "" }), "Wartender schickt Rückmeldung");
// ---- Freigeschaltet ----
await darf(getDoc(doc(frei, "users/frei/fluege/f1")), "Freigeschalteter liest eigene Fahrten");
await darf(setDoc(doc(frei, "users/frei/fluege/f2"), { a: 2 }), "Freigeschalteter schreibt eigene Fahrten");
await nicht(getDoc(doc(frei, "users/anderer")), "Freigeschalteter liest fremdes Flugbuch");
await nicht(setDoc(doc(frei, "users/anderer"), { x: 1 }), "Freigeschalteter überschreibt fremdes Flugbuch");
await nicht(setDoc(doc(frei, "freigaben/anderer"), { email: "a@x.at" }), "Freigeschalteter schaltet andere frei");
await nicht(getDocs(collection(frei, "freigaben")), "Freigeschalteter listet alle Freigaben");
await darf(getDoc(doc(frei, "freigaben/frei")), "Freigeschalteter liest eigene Freigabe");
await darf(setDoc(doc(frei, "live/" + "f".repeat(24)), liveDoc("frei")), "Verfolger-Link anlegen (gültige Daten)");
await nicht(setDoc(doc(frei, "live/" + "e".repeat(24)), liveDoc("frei", { werbung: "<a href=x>" })), "Verfolger-Link mit fremden Zusatzfeldern");
await nicht(setDoc(doc(frei, "live/" + "d".repeat(24)), liveDoc("frei", { spur: Array(5000).fill(1) })), "Verfolger-Link mit übergroßer Spur");
await nicht(setDoc(doc(frei, "live/" + "c".repeat(24)), liveDoc("frei", { ablauf: jetzt + 48 * H })), "Verfolger-Link länger als 13 Stunden gültig");
await nicht(setDoc(doc(frei, "live/kurz"), liveDoc("frei")), "Verfolger-Link mit kurzem, erratbarem Code");
await nicht(setDoc(doc(frei, "live/" + "b".repeat(24)), liveDoc("anderer")), "Verfolger-Link im Namen eines anderen");
await darf(updateDoc(doc(frei, "live/" + TOK), { lat: 47.2, zeit: jetzt + 1 }), "Eigenen Verfolger-Link aktualisieren");
await nicht(updateDoc(doc(frei, "live/" + TOK), { ablauf: jetzt + 13 * H }), "Gültigkeit des Links nachträglich verlängern");
await darf(getDocs(query(collection(frei, "live"), where("uid", "==", "frei"))), "Eigene Verfolger-Links auflisten");
await nicht(getDocs(collection(frei, "live")), "Alle Verfolger-Links auflisten");
await darf(setDoc(doc(frei, "fehler/e9"), { uid: "frei", email: "frei@x.at", msg: "x", quelle: "y", zeit: jetzt, version: "v", geraet: "g" }), "Fehlerbericht senden");
await nicht(setDoc(doc(frei, "fehler/e8"), { uid: "frei", email: "frei@x.at", msg: "x".repeat(600), quelle: "y", zeit: jetzt, version: "v", geraet: "g" }), "Übergroßer Fehlerbericht");
await nicht(setDoc(doc(frei, "fehler/e7"), { uid: "anderer", email: "frei@x.at", msg: "x", quelle: "y", zeit: jetzt, version: "v", geraet: "g" }), "Fehlerbericht im Namen eines anderen");
await nicht(getDocs(collection(frei, "fehler")), "Freigeschalteter liest Fehlerprotokoll");
await nicht(getDocs(collection(frei, "rueckmeldungen")), "Freigeschalteter liest Rückmeldungen anderer");
await darf(deleteDoc(doc(frei, "freigaben/frei")), "Eigene Freigabe löschen (Konto löschen)");
// ---- Administrator ----
await darf(getDocs(collection(admin, "anfragen")), "Administrator liest Anfragen");
await darf(setDoc(doc(admin, "freigaben/wartet"), { email: "wartet@x.at", zeit: jetzt }), "Administrator schaltet frei");
await darf(getDocs(collection(admin, "fehler")), "Administrator liest Fehlerprotokoll");
await darf(getDocs(collection(admin, "rueckmeldungen")), "Administrator liest Rückmeldungen");
await nicht(getDoc(doc(admin, "users/anderer")), "Administrator liest fremdes Flugbuch in der App");
await env.cleanup();
console.log(log.join("\n"));
const fehler = log.filter(x => !x.startsWith("OK")).length;
console.log(`\n${log.length - fehler} OK, ${fehler} Probleme`);
process.exit(fehler ? 1 : 0);
