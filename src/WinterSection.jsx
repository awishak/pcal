// 2027 winter tournament date availability.
//
// The form lives at /winter (unlisted, the link gets sent around) and the
// answers at /winterresults, for the commissioner, the team reps and the
// registrars.
//
// Storage is the surveys feature, slug winter-2027, created by
// supabase/winter_2027_dates.sql. Questions are found by position, which is
// the only thing that file and this one have to agree on:
//   0 dates (multi, at least 3)   1 summer team (single)
//   2 name (text)                 3 email (text)
//   4 comments (text, optional)
//
// The name is picked from the league rosters (players prop, built from season
// data in App.jsx) and saved as "Mark Shacker (SJO)", the same shape the awards
// ballot uses. Someone who has never played types a name instead, and it is
// saved bare. The results page matches the saved label back to the roster to
// link the player page. Email is always typed.
//
// No login to answer. One answer per device, enforced by survey_submit.
// The results page reads winter_2027_export (supabase/winter_2027_staff_access.sql),
// which the database only returns to the survey's owner and to logins holding
// the commissioner, admin, team_rep or registrar role, so hiding the page is
// not what keeps answers private. Until that file has been run the page falls
// back to survey_export, which answers the owner alone.

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase";
import { LoginModal } from "./LiveSection";
import { CHART_TEAM_COLORS, TEAM_COLORS, textOnTeam } from "./teamColors.js";
import {
  fetchSurvey,
  hasResponded,
  submitResponse,
  exportSurvey,
  getRespondentKey,
  toCsv,
  downloadCsv,
} from "./features/surveys";

const SLUG = "winter-2027";
const TITLE = "2027 Winter Tournament Interest Form";
const POS = { dates: 0, team: 1, name: 2, email: 3, comments: 4 };
const MIN_DATES = 3;

// Dates taken off the table. They stay in the database, with the answers
// already given to them, and in the CSV. The form stops offering them and the
// results page stops showing them.
const DROPPED_DATES = ["Sun Jan 10"];
const liveDate = (label) => !DROPPED_DATES.includes(label);

// The form wears the league's navy and gold, the same card the link preview
// shows, so the page somebody lands on looks like the picture they tapped.
const NAVY = "#1b4585";
const INK = "#12305f";
const GOLD = "#f4c430";

// The summer team answers, matched to the team codes the colours are keyed on.
const TEAM_CODE = { Hayward: "HAY", Modesto: "MOD", Pacific: "PDF", Pleasanton: "PLE", Sacramento: "SAC", "San Jose": "SJO" };
const teamColor = (label) => CHART_TEAM_COLORS[TEAM_CODE[label]] || "#57534e";
const teamShort = (label) => TEAM_CODE[label] ? label : "Did not play";

// Photos are stored under the game log's name, last name first ("ISHAK Andrew"),
// and the form saves first name first, so both are keyed on their words in
// alphabetical order.
const photoKey = (name) => String(name || "").toLowerCase().split(/\s+/).filter(Boolean).sort().join(" ");
const bareName = (label) => String(label || "").replace(/\s*\([A-Z]{2,4}\)\s*$/, "");
const initials = (name) => bareName(name).split(/\s+/).filter(Boolean).map(w => w[0]).slice(0, 2).join("").toUpperCase();

function Face({ name, url, size = 40 }) {
  const box = { width: size, height: size };
  if (url) {
    return <img src={url} alt="" loading="lazy" className="shrink-0 rounded-full"
      style={{ ...box, objectFit: "cover", objectPosition: "top center", background: "#dfe6f1" }} />;
  }
  return (
    <span aria-hidden="true" className="flex shrink-0 items-center justify-center rounded-full font-black"
      style={{ ...box, background: NAVY, color: GOLD, fontSize: Math.round(size * 0.4) }}>
      {initials(name)}
    </span>
  );
}

// One person: the face and the name joined in one pill. A player on the
// rosters links to his player page.
function Person({ label, player, url }) {
  const cls = "inline-flex items-center gap-2 rounded-full border-2 bg-white py-1 pl-1 pr-3 text-[16px] font-bold";
  const style = { borderColor: "#c9d5e8", color: INK };
  const inner = <><Face name={label} url={url} size={36} /><span className="whitespace-nowrap">{bareName(label) || "(no name)"}</span></>;
  return player
    ? <a href={"/player/" + player.slug} target="_blank" rel="noopener noreferrer" className={cls + " active:opacity-60"} style={style}>{inner}</a>
    : <span className={cls} style={style}>{inner}</span>;
}

// The three running the tournament. On each date they sit above the roster,
// larger, when they can make it.
const LEADS = ["Andrew Ishak", "Andrew Sharkawy", "Marios Tawdros"].map(photoKey);
const isLead = (label) => LEADS.includes(photoKey(bareName(label)));

// The team a person is shown with: the summer team they answered, and for
// someone who did not play last summer, none.
const NO_TEAM = "#57534e";
function TeamTag({ code }) {
  if (!code) return null;
  return (
    <span className="shrink-0 rounded-md px-2 py-0.5 text-[15px] font-black"
      style={{ background: TEAM_COLORS[code] || NO_TEAM, color: textOnTeam(code) }}>{code}</span>
  );
}

// A lead: a large face with the name joined underneath, the team's colour
// around both.
function LeadCard({ row, player, url }) {
  const code = TEAM_CODE[row.team] || "";
  const color = TEAM_COLORS[code] || NO_TEAM;
  const cls = "flex min-w-0 flex-col items-center overflow-hidden rounded-2xl border-[3px] bg-white pt-3";
  const inner = (
    <>
      <Face name={row.name} url={url} size={76} />
      <span className="mt-2 flex items-center gap-1.5 px-1">
        <TeamTag code={code} />
      </span>
      <span className="mt-2 block w-full px-1 py-1.5 text-center text-[16px] font-black leading-tight"
        style={{ background: color, color: textOnTeam(code) }}>{bareName(row.name)}</span>
    </>
  );
  return player
    ? <a href={"/player/" + player.slug} target="_blank" rel="noopener noreferrer" className={cls + " active:opacity-60"} style={{ borderColor: color }}>{inner}</a>
    : <div className={cls} style={{ borderColor: color }}>{inner}</div>;
}

// One line of a date's roster: face, name, team, boxed in the team's colour.
function RosterRow({ row, player, url }) {
  const code = TEAM_CODE[row.team] || "";
  const color = TEAM_COLORS[code] || NO_TEAM;
  const cls = "flex items-center gap-3 rounded-xl border-2 bg-white py-1 pl-1 pr-2";
  const inner = (
    <>
      <Face name={row.name} url={url} size={40} />
      <span className="min-w-0 flex-1 truncate text-[16px] font-bold" style={{ color: INK }}>{bareName(row.name) || "(no name)"}</span>
      <TeamTag code={code} />
    </>
  );
  return player
    ? <a href={"/player/" + player.slug} target="_blank" rel="noopener noreferrer" className={cls + " active:opacity-60"} style={{ borderColor: color }}>{inner}</a>
    : <div className={cls} style={{ borderColor: color }}>{inner}</div>;
}

// Local only: `npm run dev` and /winterresults?mock shows the results page
// with made-up answers, so the layout can be checked without a login. The
// build drops this, since import.meta.env.DEV is false there.
const MOCK = import.meta.env.DEV && typeof window !== "undefined" && /[?&]mock/.test(window.location.search);
function mockExport(roster) {
  const dates = ["Sun Jan 10", "Sat Jan 23", "Sat Jan 30", "Sat Feb 6", "Sun Feb 7", "Sat Feb 20", "Sun Feb 21"];
  const teams = ["Hayward", "Modesto", "Pacific", "Pleasanton", "Sacramento", "San Jose", "I did not play this last summer."];
  const responses = [];
  const lead = roster.filter(x => isLead(x.name));
  for (let i = 0; i < 23; i++) {
    const picks = dates.filter((_, d) => (i * 7 + d * 5) % 11 < 5 + (d === 2 ? 4 : 0));
    responses.push({
      id: "r" + i, created_at: new Date(2026, 11, 20 + (i % 9), 9 + (i % 10), i * 7 % 60).toISOString(),
      answers: {
        q0: { labels: picks.length >= 3 ? picks : dates.slice(0, 3) },
        q1: { labels: [teams[i % teams.length]] },
        q2: { text: lead[i] ? rosterLabel(lead[i]) : i % 7 === 6 || !roster[i * 3] ? "Test Player " + (i + 1) : rosterLabel(roster[i * 3]) },
        q3: { text: "player" + (i + 1) + "@example.com" },
        q4: { text: i % 5 === 0 ? "Saturdays are better for me, and earlier in the day if we can." : "" },
      },
    });
  }
  responses.push({ ...responses[4], id: "dupe", created_at: new Date(2026, 11, 29, 12).toISOString() });
  return { slug: SLUG, title: TITLE, anonymous: true, responses,
    questions: [0, 1, 2, 3, 4].map(n => ({ id: "q" + n, position: n, prompt: "", type: "text" })) };
}

function Hero({ intro }) {
  return (
    <div className="rounded-3xl px-5 py-6" style={{ background: NAVY }}>
      <div className="flex items-center gap-3">
        <img src="/apple-touch-icon.png" alt="" width="52" height="52"
          className="rounded-xl" style={{ border: `2px solid ${GOLD}` }} />
        <span className="text-[20px] font-black tracking-wide" style={{ color: GOLD }}>PCAL</span>
      </div>
      <h2 className="mt-4 text-[34px] font-black leading-none text-white">{TITLE}</h2>
      {intro && <p className="mt-3 text-[17px] leading-relaxed text-white">{intro}</p>}
    </div>
  );
}

const rosterLabel = (p) => `${p.name} (${p.team})`;

export default function WinterSection({ view = "form", players = [] }) {
  return view === "results" ? <ResultsPage players={players} /> : <FormPage players={players} />;
}

// ------------------------------------------------------------------- form

function FormPage({ players }) {
  const [survey, setSurvey] = useState(null);
  const [key, setKey] = useState("");
  const [answered, setAnswered] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const k = await getRespondentKey(SLUG);
        const [s, done] = await Promise.all([
          fetchSurvey(supabase, SLUG),
          hasResponded(supabase, SLUG, k).catch(() => false),
        ]);
        if (!alive) return;
        setKey(k); setSurvey(s); setAnswered(!!done);
      } catch (e) {
        if (alive) setErr(e.message || "Could not load the form.");
      }
      if (alive) setLoading(false);
    })();
    return () => { alive = false; };
  }, []);

  if (loading) return <Shell><p className="text-[15px] text-gray-700">Loading...</p></Shell>;
  if (err) return <Shell><p className="text-[15px] font-bold text-red-700">{err}</p></Shell>;
  if (!survey) {
    return <Shell><Card><p className="text-[15px] text-gray-900">This form is not open yet.</p></Card></Shell>;
  }
  if (answered) {
    return (
      <Shell>
        <Card>
          <p className="text-[17px] font-black text-gray-900">Your dates are in.</p>
          <p className="text-[15px] text-gray-900 leading-relaxed mt-1">
            Thanks. We will announce the date once we have heard from everyone.
          </p>
        </Card>
      </Shell>
    );
  }
  if (!survey.accepting) {
    return <Shell><Card><p className="text-[15px] text-gray-900">This form is closed.</p></Card></Shell>;
  }
  return <Form survey={survey} players={players} respondentKey={key} onDone={() => setAnswered(true)} />;
}

function Shell({ children }) {
  return (
    <div className="pb-24 pt-1">
      <Hero />
      <div className="mt-3">{children}</div>
    </div>
  );
}

function Card({ children, bad = false, id }) {
  return (
    <div id={id} className={`rounded-3xl border-2 bg-white p-4 mb-3 ${bad ? "border-red-500" : "border-gray-200"}`}>
      {children}
    </div>
  );
}

// "Sun Jan 10" becomes a weekday line over a month and day line.
function splitDate(label) {
  const parts = String(label || "").trim().split(/\s+/);
  return { day: parts[0] || "", rest: parts.slice(1).join(" ") };
}

function Form({ survey, players, respondentKey, onDone }) {
  const byPos = useMemo(() => {
    const m = {};
    survey.questions.forEach(q => { m[q.position] = q; });
    return m;
  }, [survey]);
  const qDates = useMemo(() => {
    const q = byPos[POS.dates];
    return q ? { ...q, options: q.options.filter(o => liveDate(o.label)) } : q;
  }, [byPos]);
  const qTeam = byPos[POS.team];
  const qName = byPos[POS.name];
  const qEmail = byPos[POS.email], qComments = byPos[POS.comments];

  const [dates, setDates] = useState([]);
  const [team, setTeam] = useState("");
  const [name, setName] = useState("");
  const [picked, setPicked] = useState(null);       // a roster entry
  const [notListed, setNotListed] = useState(false);
  const [email, setEmail] = useState("");
  const [comments, setComments] = useState("");
  const [problems, setProblems] = useState({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  // Every typed word has to start some word of the name, so "mar sh" finds
  // Mark Shacker and "shack" does too.
  const matches = useMemo(() => {
    const words = name.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (picked || notListed || !words.length || name.trim().length < 2) return [];
    return players.filter(p => {
      const parts = p.name.toLowerCase().split(/\s+/);
      return words.every(w => parts.some(x => x.startsWith(w)));
    }).slice(0, 8);
  }, [name, picked, notListed, players]);

  if (!qDates || !qTeam || !qName) {
    return <Shell><p className="text-[15px] font-bold text-red-700">The form is not set up yet.</p></Shell>;
  }

  const toggleDate = (id) =>
    setDates(d => d.includes(id) ? d.filter(x => x !== id) : [...d, id]);

  const submit = async () => {
    const found = {};
    if (dates.length < MIN_DATES) found.dates = `Choose at least ${MIN_DATES} dates.`;
    if (!team) found.team = "Choose one.";
    if (!picked && !name.trim()) found.name = "Please add your name.";
    else if (!picked && !notListed && players.length) found.name = "Tap your name in the list, or tap I am not on the list.";
    if (!email.trim()) found.email = "Please add your email address.";
    else if (!email.includes("@")) found.email = "That does not look like an email address.";
    setProblems(found);
    const first = ["dates", "team", "name", "email"].find(k => found[k]);
    if (first) {
      const el = document.getElementById("wq-" + first);
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setBusy(true); setErr("");
    const answers = [
      { question_id: qDates.id, option_ids: dates },
      { question_id: qTeam.id, option_ids: [team] },
      { question_id: qName.id, text_value: picked ? rosterLabel(picked) : name.trim() },
    ];
    if (qEmail) answers.push({ question_id: qEmail.id, text_value: email.trim() });
    if (qComments && comments.trim()) answers.push({ question_id: qComments.id, text_value: comments.trim() });
    try {
      await submitResponse(supabase, SLUG, respondentKey, answers);
      onDone();
    } catch (e) {
      if (e && e.code === "already_responded") { onDone(); return; }
      setErr(e.message || "Something went wrong. Your answer was not recorded.");
      setBusy(false);
    }
  };

  const inputCls = "mt-2 w-full rounded-xl border border-gray-300 bg-white px-3 py-3 text-[16px] text-gray-900 outline-none focus:border-gray-900";

  return (
    <div className="pb-24 pt-1">
      <Hero intro={survey.description} />

      <div className="mt-3">
        <div id="wq-dates" className="rounded-3xl px-4 py-5 mb-3" style={{ background: NAVY }}>
          <h3 className="text-[22px] font-black leading-tight text-white">{qDates.prompt}</h3>
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            {qDates.options.map((o, i) => {
              const on = dates.includes(o.id);
              const lone = i === qDates.options.length - 1 && qDates.options.length % 2 === 1;
              const d = splitDate(o.label);
              return (
                <button key={o.id} type="button" aria-pressed={on} onClick={() => toggleDate(o.id)}
                  className={`relative rounded-2xl px-3 py-3.5 text-center transition active:opacity-70 ${lone ? "col-span-2" : ""}`}
                  style={{ background: on ? GOLD : "#ffffff", color: INK,
                    boxShadow: on ? "0 0 0 3px #ffffff inset" : "none" }}>
                  <span className="block text-[15px] font-bold uppercase tracking-wider">{d.day}</span>
                  <span className="block text-[26px] font-black leading-tight">{d.rest}</span>
                  {on && (
                    <span aria-hidden="true" className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full text-[15px] font-black text-white"
                      style={{ background: INK }}>&#10003;</span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="mt-4 text-[17px] font-black" style={{ color: problems.dates ? "#ffffff" : GOLD }}>
            {problems.dates
              ? <span className="rounded-lg bg-red-700 px-2 py-1">{problems.dates}</span>
              : `${dates.length} chosen`}
          </p>
        </div>

        <Card id="wq-team" bad={!!problems.team}>
          <h3 className="text-[17px] font-black text-gray-900">{qTeam.prompt}</h3>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {qTeam.options.map((o, i) => {
              const on = team === o.id;
              const last = i === qTeam.options.length - 1 && qTeam.options.length % 2 === 1;
              return (
                <button key={o.id} type="button" aria-pressed={on} onClick={() => setTeam(on ? "" : o.id)}
                  className={`rounded-2xl border px-3 py-3 text-left text-[15px] font-bold transition active:opacity-60 ${
                    last ? "col-span-2" : ""} ${
                    on ? "text-white" : "border-gray-300 bg-white text-gray-900"}`}
                  style={on ? { background: NAVY, borderColor: NAVY } : undefined}>
                  {o.label}
                </button>
              );
            })}
          </div>
          {problems.team && <p className="mt-3 text-[15px] font-bold text-red-700">{problems.team}</p>}
        </Card>

        <Card id="wq-name" bad={!!problems.name}>
          <label htmlFor="w-name" className="block text-[17px] font-black text-gray-900">{qName.prompt}</label>
          {picked ? (
            <div className="mt-2 flex items-center gap-2 rounded-xl px-3 py-3" style={{ background: NAVY }}>
              <span className="text-[17px] font-black text-white">{picked.name}</span>
              <span className="text-[15px] font-bold" style={{ color: GOLD }}>{picked.team} {picked.year}</span>
              <button type="button" onClick={() => { setPicked(null); setName(""); }}
                className="ml-auto rounded-lg border border-white px-3 py-1.5 text-[15px] font-bold text-white active:opacity-60">
                Change
              </button>
            </div>
          ) : (
            <>
              <input id="w-name" type="text" autoComplete="off" value={name}
                placeholder="Start typing your name"
                onChange={e => { setName(e.target.value); setNotListed(false); }} className={inputCls} />
              {matches.length > 0 && (
                <div className="mt-2 space-y-1.5">
                  {matches.map(p => (
                    <button key={p.slug} type="button" onClick={() => { setPicked(p); setProblems(x => ({ ...x, name: "" })); }}
                      className="flex w-full items-baseline gap-2 rounded-xl border border-gray-300 bg-white px-3 py-3 text-left active:opacity-60">
                      <span className="text-[17px] font-bold text-gray-900">{p.name}</span>
                      <span className="text-[15px] text-gray-700">{p.team} {p.year}</span>
                    </button>
                  ))}
                </div>
              )}
              {name.trim().length >= 2 && players.length > 0 && (
                notListed ? (
                  <p className="mt-2 text-[15px] text-gray-900">We will use the name as you typed it.</p>
                ) : (
                  <button type="button" onClick={() => { setNotListed(true); setProblems(x => ({ ...x, name: "" })); }}
                    className="mt-2 w-full rounded-xl border border-gray-300 bg-white px-3 py-3 text-left text-[15px] font-bold text-gray-900 active:opacity-60">
                    I am not on the list
                  </button>
                )
              )}
            </>
          )}
          {problems.name && <p className="mt-2 text-[15px] font-bold text-red-700">{problems.name}</p>}
        </Card>

        {qEmail && (
          <Card id="wq-email" bad={!!problems.email}>
            <label htmlFor="w-email" className="block text-[17px] font-black text-gray-900">{qEmail.prompt}</label>
            <input id="w-email" type="email" autoComplete="email" inputMode="email" value={email}
              onChange={e => setEmail(e.target.value)} className={inputCls} />
            {problems.email && <p className="mt-2 text-[15px] font-bold text-red-700">{problems.email}</p>}
          </Card>
        )}

        {qComments && (
          <Card>
            <label htmlFor="w-comments" className="block text-[17px] font-black text-gray-900">{qComments.prompt}</label>
            <textarea id="w-comments" rows={3} value={comments}
              onChange={e => setComments(e.target.value)} className={inputCls} />
          </Card>
        )}
      </div>

      {err && <p className="mb-3 text-[15px] font-bold text-red-700">{err}</p>}

      <button onClick={submit} disabled={busy}
        className="w-full rounded-2xl px-4 py-4 text-[20px] font-black text-white active:opacity-60 disabled:opacity-40"
        style={{ background: NAVY }}>
        {busy ? "Sending..." : "Send my dates"}
      </button>
      <p className="mt-4 text-center text-[15px] text-gray-900">
        Contact Marios Tawdros or Andrew Sharkawy with questions.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- results

function ResultsPage({ players }) {
  const [session, setSession] = useState(undefined);
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [showLogin, setShowLogin] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedPlayers, setCopiedPlayers] = useState(false);
  // The two dates being compared. Empty until one is tapped, and until then
  // the two most picked dates stand in.
  const [cmpA, setCmpA] = useState("");
  const [cmpB, setCmpB] = useState("");

  useEffect(() => {
    let alive = true;
    if (MOCK) { setSession({ user: { email: "mock" } }); return () => { alive = false; }; }
    supabase.auth.getSession().then(({ data: d }) => {
      if (alive) setSession(d && d.session ? d.session : null);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { if (alive) setSession(s || null); });
    return () => { alive = false; if (sub && sub.subscription) sub.subscription.unsubscribe(); };
  }, []);

  const load = useCallback(() => {
    setErr(""); setData(null);
    if (MOCK) { setData(mockExport(players)); return; }
    supabase.rpc("winter_2027_export").then(({ data: d, error }) => {
      if (!error && d) { setData(d); return; }
      exportSurvey(supabase, SLUG)
        .then(setData)
        .catch(() => setErr("This login cannot open the answers."));
    });
  }, [players]);

  useEffect(() => { if (session) load(); }, [session, load]);

  const view = useMemo(() => {
    if (!data) return null;
    const q = {};
    data.questions.forEach(x => { q[x.position] = x.id; });
    const all = data.responses.map(r => {
      const a = r.answers || {};
      const text = (pos) => (a[q[pos]] && a[q[pos]].text) || "";
      const labels = (pos) => (a[q[pos]] && a[q[pos]].labels) || [];
      return {
        id: r.id, at: r.created_at, name: text(POS.name), email: text(POS.email),
        comments: text(POS.comments), team: labels(POS.team)[0] || "", dates: labels(POS.dates).filter(liveDate),
      };
    });
    // One row per person. Someone who answered twice, from a second device,
    // is matched on name or on email and keeps the later answer. The earlier
    // one stays in the database and in the CSV.
    const rows = [];
    const seen = {};
    [...all].sort((x, y) => String(y.at).localeCompare(String(x.at))).forEach(r => {
      const keys = [r.name && "n:" + photoKey(bareName(r.name)), r.email && "e:" + r.email.trim().toLowerCase()].filter(Boolean);
      if (keys.some(k => seen[k])) return;
      keys.forEach(k => { seen[k] = true; });
      rows.push(r);
    });
    rows.reverse();
    const count = (list) => {
      const m = {};
      list.forEach(k => { m[k] = (m[k] || 0) + 1; });
      return m;
    };
    return { rows, dupes: all.length - rows.length, teamCount: count(rows.map(r => r.team).filter(Boolean)) };
  }, [data]);

  // Dates in the order they sit on the form, which survey_export does not
  // carry, so read it from the survey itself.
  const [dateOrder, setDateOrder] = useState([]);
  useEffect(() => {
    let alive = true;
    fetchSurvey(supabase, SLUG).then(s => {
      if (!alive || !s) return;
      const dq = s.questions.find(x => x.position === POS.dates);
      if (dq) setDateOrder(dq.options.map(o => o.label).filter(liveDate));
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const [photos, setPhotos] = useState({});
  useEffect(() => {
    let alive = true;
    supabase.from("player_photos").select("id, image_url").then(({ data: rows }) => {
      if (!alive || !rows) return;
      const m = {};
      rows.forEach(r => { if (r.id && r.image_url) m[photoKey(r.id)] = r.image_url; });
      setPhotos(m);
    });
    return () => { alive = false; };
  }, []);
  const photoFor = (label) => photos[photoKey(bareName(label))] || "";
  const people = (labels) => (
    <div className="flex flex-wrap gap-2">
      {labels.map((label, i) => (
        <Person key={label + i} label={label} player={byLabel[label]} url={photoFor(label)} />
      ))}
    </div>
  );

  const byLabel = useMemo(() => {
    const m = {};
    players.forEach(p => { m[rosterLabel(p)] = p; });
    return m;
  }, [players]);

  const th = "px-4 py-3 text-left text-[16px] font-black text-white whitespace-nowrap";
  const td = "px-4 py-3 text-[16px] text-gray-900 align-middle";
  const btn = "rounded-xl border-2 bg-white px-4 py-2.5 text-[16px] font-bold active:opacity-60";
  const btnStyle = { borderColor: NAVY, color: INK };
  const h3 = "mt-8 text-[22px] font-black text-gray-900";

  if (session === undefined) {
    return <Shell><p className="text-[15px] text-gray-700">Loading...</p></Shell>;
  }
  if (!session) {
    return (
      <Shell>
        <Card>
          <p className="text-[15px] text-gray-900 mb-3">The answers are for the team reps. Log in to see them.</p>
          <button onClick={() => setShowLogin(true)}
            className="w-full rounded-2xl bg-gray-900 px-4 py-3 text-[15px] font-black text-white active:opacity-60">
            Log in
          </button>
        </Card>
        {showLogin && (
          <LoginModal emailTitle="Log in" onClose={() => setShowLogin(false)}
            onLogin={() => setShowLogin(false)} />
        )}
      </Shell>
    );
  }
  if (err) {
    return (
      <Shell>
        <Card>
          <p className="text-[15px] font-bold text-red-700">{err}</p>
          <p className="text-[15px] text-gray-900 mt-2">
            Logged in as {session.user ? session.user.email : "someone"}. Only a team rep's login can open this.
          </p>
        </Card>
      </Shell>
    );
  }
  if (!view) return <Shell><p className="text-[15px] text-gray-700">Loading...</p></Shell>;

  const dateRows = (dateOrder.length ? dateOrder
    : [...new Set(view.rows.flatMap(r => r.dates))]).map(label => {
    const who = view.rows.filter(r => r.dates.includes(label))
      .sort((a, b) => bareName(a.name).localeCompare(bareName(b.name)));
    return { label, who, leads: who.filter(r => isLead(r.name)), rest: who.filter(r => !isLead(r.name)) };
  });
  const best = Math.max(0, ...dateRows.map(d => d.who.length));

  // Compare two dates: who is only on the first, only on the second, on both.
  const ranked = [...dateRows].sort((a, b) => b.who.length - a.who.length);
  const dateA = dateRows.find(d => d.label === cmpA) || ranked[0];
  const dateB = dateRows.find(d => d.label === cmpB && d !== dateA) || ranked.find(d => d !== dateA);
  const cmp = dateA && dateB ? {
    onlyA: dateA.who.filter(r => !dateB.who.includes(r)),
    onlyB: dateB.who.filter(r => !dateA.who.includes(r)),
    both: dateA.who.filter(r => dateB.who.includes(r)),
  } : null;
  const pickRow = (label, chosen, other, set, setOther) => (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <span className="w-full text-[16px] font-black text-gray-900 sm:w-28">{label}</span>
      {dateRows.map(d => {
        const on = d === chosen;
        return (
          <button key={d.label} type="button" aria-pressed={on}
            onClick={() => { if (d === other) setOther(chosen.label); set(d.label); }}
            className="rounded-xl border-2 px-3 py-2 text-[16px] font-bold active:opacity-60"
            style={on ? { background: NAVY, borderColor: NAVY, color: "#ffffff" } : { background: "#ffffff", borderColor: NAVY, color: INK }}>
            {d.label}
          </button>
        );
      })}
    </div>
  );
  const cmpColumn = (title, rows, gold) => (
    <div className="rounded-3xl border-2 border-gray-200 bg-white p-3">
      <div className="flex items-center gap-4 rounded-2xl px-4 py-3"
        style={{ background: gold ? GOLD : NAVY, color: gold ? INK : "#ffffff" }}>
        <span className="text-[20px] font-black leading-tight">{title}</span>
        <span className="ml-auto text-[36px] font-black leading-none">{rows.length}</span>
      </div>
      {rows.length > 0 ? (
        <div className="mt-3 space-y-1.5">
          {rows.map(r => (
            <RosterRow key={r.id} row={r} player={byLabel[r.name]} url={photoFor(r.name)} />
          ))}
        </div>
      ) : <p className="mt-3 px-1 text-[16px] text-gray-900">Nobody.</p>}
    </div>
  );

  // The season before the tournament: the newest year anyone has on record.
  const lastYear = players.reduce((m, x) => Math.max(m, x.year), 0);
  const lastPlayers = players.filter(x => x.year === lastYear).map(x => x.name).sort((x, y) => x.localeCompare(y));
  const copyPlayers = async () => {
    try {
      await navigator.clipboard.writeText(lastPlayers.join(", "));
      setCopiedPlayers(true); setTimeout(() => setCopiedPlayers(false), 2000);
    } catch { setCopiedPlayers(false); }
  };

  const copyCsv = async () => {
    try {
      await navigator.clipboard.writeText(toCsv(data));
      setCopied(true); setTimeout(() => setCopied(false), 2000);
    } catch { setCopied(false); }
  };

  const total = view.rows.length;
  const teamRows = Object.entries(view.teamCount).sort((a, b) => b[1] - a[1]).map(([t, n]) => ({
    label: t, n, who: view.rows.filter(r => r.team === t).map(r => r.name),
  }));
  const teamBest = Math.max(0, ...teamRows.map(t => t.n));

  return (
    <div className="pb-24 pt-1">
      <Hero intro={`${total} ${total === 1 ? "person has" : "people have"} answered.${
        view.dupes ? ` ${view.dupes} repeat ${view.dupes === 1 ? "answer is" : "answers are"} left out.` : ""}`} />
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={btn} style={btnStyle} onClick={load}>Refresh</button>
        <button className={btn} style={btnStyle} onClick={copyCsv}>{copied ? "Copied" : "Copy as CSV"}</button>
        <button className={btn} style={btnStyle} onClick={() => downloadCsv(data)}>Download CSV</button>
        <a className={btn} style={btnStyle} href="/winter">Open the form</a>
      </div>

      <h3 className={h3}>Who can make each date</h3>
      <div className="mt-3 grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
        {dateRows.map(d => {
          const n = d.who.length;
          const top = best > 0 && n === best;
          const parts = splitDate(d.label);
          return (
            <div key={d.label} className="rounded-3xl border-2 bg-white p-3"
              style={{ borderColor: top ? GOLD : "#e5e7eb" }}>
              <div className="flex items-center gap-4 rounded-2xl px-4 py-3"
                style={{ background: top ? GOLD : NAVY, color: top ? INK : "#ffffff" }}>
                <div>
                  <span className="block text-[15px] font-bold uppercase tracking-wider">{parts.day}</span>
                  <span className="block whitespace-nowrap text-[28px] font-black leading-tight">{parts.rest}</span>
                </div>
                <div className="ml-auto text-right">
                  <span className="block text-[40px] font-black leading-none">{n}</span>
                  {top && <span className="block text-[15px] font-black">Most picked</span>}
                </div>
              </div>
              {d.leads.length > 0 && (
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {d.leads.map(r => (
                    <LeadCard key={r.id} row={r} player={byLabel[r.name]} url={photoFor(r.name)} />
                  ))}
                </div>
              )}
              {d.rest.length > 0 && (
                <div className="mt-3 space-y-1.5">
                  {d.rest.map(r => (
                    <RosterRow key={r.id} row={r} player={byLabel[r.name]} url={photoFor(r.name)} />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {cmp && (
        <>
          <h3 className={h3}>Compare two dates</h3>
          <div className="mt-3 rounded-3xl border-2 border-gray-200 bg-white p-4">
            {pickRow("First date", dateA, dateB, setCmpA, setCmpB)}
            {pickRow("Second date", dateB, dateA, setCmpB, setCmpA)}
          </div>
          <div className="mt-3 grid items-start gap-3 md:grid-cols-3">
            {cmpColumn(`Only ${dateA.label}`, cmp.onlyA, true)}
            {cmpColumn(`Only ${dateB.label}`, cmp.onlyB, true)}
            {cmpColumn("Both dates", cmp.both, false)}
          </div>
        </>
      )}

      <h3 className={h3}>Summer team</h3>
      <div className="mt-3 overflow-x-auto rounded-3xl border-2 border-gray-200 bg-white">
        <table className="w-full border-collapse">
          <thead><tr style={{ background: NAVY }}>
            <th className={th}>Team</th><th className={th}>People</th><th className={th}>Who</th>
          </tr></thead>
          <tbody>
            {teamRows.map(t => (
              <tr key={t.label} className="border-b border-gray-200 last:border-0">
                <td className={`${td} whitespace-nowrap font-bold`}>
                  <span className="inline-flex items-center gap-2">
                    <span className="inline-block h-4 w-4 rounded" style={{ background: teamColor(t.label) }} />
                    {teamShort(t.label)}
                  </span>
                </td>
                <td className={`${td} whitespace-nowrap`}>
                  <span className="inline-flex items-center gap-2">
                    <span className="inline-block h-3 rounded-full"
                      style={{ background: teamColor(t.label), width: `${teamBest ? Math.max(6, (t.n / teamBest) * 120) : 6}px` }} />
                    <span className="font-black">{t.n}</span>
                  </span>
                </td>
                <td className={td} style={{ minWidth: 420 }}>{people(t.who)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 className={h3}>Every answer</h3>
      <div className="mt-3 overflow-x-auto rounded-3xl border-2 border-gray-200 bg-white">
        <table className="w-full border-collapse">
          <thead><tr style={{ background: NAVY }}>
            <th className={th}>Name</th><th className={th}>On the rosters</th><th className={th}>Summer team</th><th className={th}>Dates</th>
            <th className={th}>Email</th><th className={th}>Comments</th><th className={th}>Sent</th>
          </tr></thead>
          <tbody>
            {view.rows.map((r, i) => (
              <tr key={r.id} className="border-b border-gray-200 last:border-0"
                style={{ background: i % 2 ? "#f5f7fb" : "#ffffff" }}>
                <td className={`${td} whitespace-nowrap`}>
                  <Person label={r.name} player={byLabel[r.name]} url={photoFor(r.name)} />
                </td>
                <td className={`${td} whitespace-nowrap`}>{byLabel[r.name] ? "Yes" : "Typed in"}</td>
                <td className={`${td} whitespace-nowrap`}>
                  <span className="inline-flex items-center gap-2">
                    <span className="inline-block h-4 w-4 rounded" style={{ background: teamColor(r.team) }} />
                    {teamShort(r.team)}
                  </span>
                </td>
                <td className={`${td} whitespace-nowrap`}>{r.dates.join(", ")}</td>
                <td className={`${td} whitespace-nowrap`}>{r.email}</td>
                <td className={td} style={{ minWidth: 240 }}>{r.comments}</td>
                <td className={`${td} whitespace-nowrap`}>
                  {new Date(r.at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 className={h3}>{lastYear} league players</h3>
      <div className="mt-3 rounded-3xl border-2 border-gray-200 bg-white p-4">
        <p className="text-[16px] text-gray-900">
          Everyone with a game in the {lastYear} season, {lastPlayers.length} players, in alphabetical order by first name.
        </p>
        <div className="mt-3">
          <button className={btn} style={btnStyle} onClick={copyPlayers}>{copiedPlayers ? "Copied" : "Copy the list"}</button>
        </div>
        <p className="mt-3 text-[16px] leading-relaxed text-gray-900 select-all">
          {lastPlayers.join(", ")}
        </p>
      </div>
    </div>
  );
}
