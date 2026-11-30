// Website Rens Van Minnebruggen – formulier "Vraag mijn gratis ontwerp aan"
// POST /api/aanvraag ontvangt het formulier (JSON) en mailt het via Cloudflare Email Service.
// Al de rest komt uit de statische bestanden.

const AAN = "rens.van.minnebruggen@gmail.com"; // moet geverifieerd zijn (Email Service > Destination addresses)
const VAN = { email: "aanvraag@huisartsenpraktijkoudebaan.be", name: "Website Rens Van Minnebruggen" }; // domein moet onboarded zijn in Email Sending

// Volgorde van de velden in de mail
const VELDEN = [
  "Naam", "E-mail", "Praktijk", "Discipline", "Voorbeeldwebsite",
  "Telefoon", "Adres", "Huidige website", "Online agenda", "Team",
  "Openingsuren", "Inhoud", "Stijl", "Domeinnaam", "Opmerkingen",
];
const VERPLICHT = ["Naam", "E-mail", "Praktijk", "Discipline"];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/aanvraag") {
      if (request.method !== "POST") return json({ ok: false, fout: "methode" }, 405, { Allow: "POST" });
      try {
        return await aanvraag(request, env, url);
      } catch (e) {
        console.error("aanvraag mislukt:", e && e.code, e && e.message);
        return json({ ok: false, fout: "server" }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  },
};

async function aanvraag(request, env, url) {
  // Enkel aanvragen vanaf de eigen website
  const origin = request.headers.get("Origin");
  if (origin && new URL(origin).host !== url.host) return json({ ok: false, fout: "herkomst" }, 403);
  if (Number(request.headers.get("Content-Length") || 0) > 30000) return json({ ok: false, fout: "te-groot" }, 413);

  let data;
  try { data = await request.json(); } catch { return json({ ok: false, fout: "invoer" }, 400); }
  if (!data || typeof data !== "object" || Array.isArray(data)) return json({ ok: false, fout: "invoer" }, 400);

  // Honeypot: bots vullen dit verborgen veld in. Doe alsof het gelukt is.
  if (data.website_hp) return json({ ok: true });

  const veld = (k) => String(data[k] ?? "").replace(/\r\n?/g, "\n").trim().slice(0, 3000);
  const email = veld("E-mail").replace(/\s+/g, "");

  const fout = VERPLICHT.filter((k) => !veld(k));
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fout.push("E-mail");
  if (fout.length) return json({ ok: false, fout: "invoer", velden: [...new Set(fout)] }, 400);

  const naam = veld("Naam").replace(/\s+/g, " ").slice(0, 100);
  const praktijk = veld("Praktijk").replace(/\s+/g, " ").slice(0, 120);

  const tijdstip = new Intl.DateTimeFormat("nl-BE", {
    dateStyle: "full", timeStyle: "short", timeZone: "Europe/Brussels",
  }).format(new Date());

  const regels = VELDEN.filter((k) => veld(k)).map((k) => {
    const v = veld(k);
    return v.includes("\n") ? `${k}:\n${v}` : `${k}: ${v}`;
  });

  const tekst = [
    "Nieuwe aanvraag voor een gratis ontwerp via je website.",
    "",
    ...regels.flatMap((r) => [r, ""]),
    `Verstuurd: ${tijdstip}`,
    "",
    "--",
    `Klik op 'Beantwoorden' om rechtstreeks te antwoorden aan ${naam} (${email}).`,
  ].join("\n");

  try {
    await env.EMAIL.send({
      to: AAN,
      from: VAN,
      replyTo: { email, name: naam },
      subject: `Gratis ontwerp aangevraagd: ${praktijk} (${veld("Discipline")})`,
      text: tekst,
    });
  } catch (e) {
    console.error("mail niet verstuurd:", e && e.code, e && e.message);
    return json({ ok: false, fout: "mail" }, 502);
  }
  return json({ ok: true });
}

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extra,
    },
  });
}
