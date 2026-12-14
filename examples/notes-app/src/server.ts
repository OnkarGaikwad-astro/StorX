import * as http from "node:http";
import { createClient } from "@storx/sdk";

const PORT = Number(process.env.PORT ?? 3005);
const STORX_URL = process.env.STORX_URL ?? "http://localhost:4000";
const STORX_API_KEY = process.env.STORX_API_KEY ?? "";

if (!STORX_API_KEY) {
  console.warn(
    "[Notes Example] Warning: STORX_API_KEY is not set. Set $env:STORX_API_KEY='pk_live_...' before starting."
  );
}

interface NoteRecord {
  id: string;
  title: string;
  content: string | null;
  tag: string | null;
  pinned: boolean | null;
  _created_at?: string;
  _updated_at?: string;
  [key: string]: unknown;
}

const storx = createClient({
  url: STORX_URL,
  key: STORX_API_KEY,
});

const HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>StorX Notes — SDK CRUD Demo</title>
  <style>
    :root {
      --bg: #f6f6e9; --surface: rgba(141, 190, 222, 0.35); --elevated: rgba(141, 190, 222, 0.55);
      --border: rgba(141, 190, 222, 0.6); --text: #2a4b61; --muted: #5c7f9b;
      --accent: #447a9c; --danger: #ef4444; --success: #10b981;
    }
    * { box-sizing: border-box; font-family: Inter, system-ui, sans-serif; }
    body {
      margin: 0; color: var(--text); min-height: 100vh;
      background-color: var(--bg);
      background-image:
        radial-gradient(circle at 15% 50%, rgba(141, 190, 222, 0.4), transparent 35%),
        radial-gradient(circle at 85% 30%, rgba(125, 162, 200, 0.3), transparent 30%);
      padding: 28px 18px;
    }
    .wrap { max-width: 820px; margin: 0 auto; }
    .card {
      background: var(--surface); border: 1px solid var(--border);
      backdrop-filter: blur(16px); border-radius: 16px; padding: 18px; margin-bottom: 16px;
    }
    h1 { margin: 0 0 4px; font-size: 20px; }
    p.sub { margin: 0; font-size: 13px; color: var(--muted); }
    .row { display: flex; gap: 10px; flex-wrap: wrap; }
    input, textarea {
      width: 100%; padding: 10px 12px; border-radius: 10px;
      border: 1px solid var(--border); background: rgba(255,255,255,0.65);
      color: var(--text); font-size: 13px; outline: none;
    }
    button {
      border: 1px solid var(--border); background: var(--elevated); color: var(--text);
      padding: 8px 14px; border-radius: 999px; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    button.primary { background: var(--accent); color: #fff; border-color: var(--accent); }
    button.danger { color: var(--danger); }
    .notes { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 12px; }
    .note { display: flex; flex-direction: column; justify-content: space-between; gap: 10px; }
    .tag { display: inline-block; font-size: 11px; padding: 2px 8px; border-radius: 999px; background: var(--elevated); }
    .err { color: var(--danger); font-size: 12px; margin-bottom: 10px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card row" style="justify-content: space-between; align-items: center;">
      <div>
        <h1>StorX Notes Demo</h1>
        <p class="sub">Real-time CRUD powered by <code>@storx/sdk</code> + Google Drive</p>
      </div>
      <div class="row">
        <button onclick="filterPinned = !filterPinned; loadNotes()">Toggle Pinned</button>
        <button onclick="loadNotes()">Refresh</button>
      </div>
    </div>

    <div id="err" class="err"></div>

    <form class="card" onsubmit="createNote(event)">
      <div class="row" style="margin-bottom: 10px;">
        <input id="title" placeholder="Note title..." required style="flex: 2;" />
        <input id="tag" placeholder="Tag (e.g. work, idea)" style="flex: 1;" />
      </div>
      <textarea id="content" rows="3" placeholder="Write your note..."></textarea>
      <div class="row" style="justify-content: flex-end; margin-top: 10px;">
        <button type="submit" class="primary">Save Note</button>
      </div>
    </form>

    <div id="notes" class="notes"></div>
  </div>

  <script>
    let filterPinned = false;
    const errEl = document.getElementById("err");

    async function api(path, opts) {
      errEl.textContent = "";
      const res = await fetch(path, opts);
      const json = await res.json();
      if (!res.ok || json.error) {
        throw new Error(json.error?.message || "Request failed");
      }
      return json.data;
    }

    async function loadNotes() {
      try {
        const qs = filterPinned ? "?pinned=true" : "";
        const notes = await api("/api/notes" + qs);
        const container = document.getElementById("notes");
        if (!notes.length) {
          container.innerHTML = '<div class="card"><p class="sub">No notes yet. Create one above!</p></div>';
          return;
        }
        container.innerHTML = notes.map(n => \`
          <div class="card note">
            <div>
              <div class="row" style="justify-content: space-between; align-items: center; margin-bottom: 6px;">
                <strong>\${escapeHtml(n.title)}</strong>
                \${n.pinned ? '<span class="tag">Pinned</span>' : ''}
              </div>
              <p style="font-size: 13px; margin: 0 0 8px; white-space: pre-wrap;">\${escapeHtml(n.content || "")}</p>
              \${n.tag ? '<span class="tag">' + escapeHtml(n.tag) + '</span>' : ''}
            </div>
            <div class="row" style="justify-content: flex-end;">
              <button onclick="togglePin('\${n.id}', \${!n.pinned})">\${n.pinned ? 'Unpin' : 'Pin'}</button>
              <button onclick="editNote('\${n.id}', \${JSON.stringify(n.title)}, \${JSON.stringify(n.content || '')})">Edit</button>
              <button class="danger" onclick="deleteNote('\${n.id}')">Delete</button>
            </div>
          </div>
        \`).join("");
      } catch (e) {
        errEl.textContent = e.message;
      }
    }

    async function createNote(e) {
      e.preventDefault();
      try {
        await api("/api/notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: document.getElementById("title").value,
            content: document.getElementById("content").value,
            tag: document.getElementById("tag").value || null,
            pinned: false
          })
        });
        document.getElementById("title").value = "";
        document.getElementById("content").value = "";
        document.getElementById("tag").value = "";
        loadNotes();
      } catch (e) {
        errEl.textContent = e.message;
      }
    }

    async function togglePin(id, pinned) {
      await api("/api/notes/" + id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pinned })
      });
      loadNotes();
    }

    async function editNote(id, oldTitle, oldContent) {
      const title = prompt("New title:", oldTitle);
      if (title === null) return;
      const content = prompt("New content:", oldContent);
      if (content === null) return;
      await api("/api/notes/" + id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, content })
      });
      loadNotes();
    }

    async function deleteNote(id) {
      if (!confirm("Delete this note?")) return;
      await api("/api/notes/" + id, { method: "DELETE" });
      loadNotes();
    }

    function escapeHtml(s) {
      return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }

    loadNotes();
  </script>
</body>
</html>`;

async function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  const sendJson = (status: number, body: unknown) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };

  if (req.method === "GET" && url.pathname === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(HTML);
    return;
  }

  if (!STORX_API_KEY) {
    sendJson(500, {
      data: null,
      error: { message: "STORX_API_KEY env var is not set on the Notes example server." },
    });
    return;
  }

  try {
    // List notes
    if (req.method === "GET" && url.pathname === "/api/notes") {
      let query = storx.from<NoteRecord>("notes").select("*").order("_created_at", { ascending: false });
      if (url.searchParams.get("pinned") === "true") {
        query = query.eq("pinned", true);
      }
      const result = await query;
      sendJson(result.error ? 400 : 200, result);
      return;
    }

    // Create note
    if (req.method === "POST" && url.pathname === "/api/notes") {
      const body = await readJsonBody(req);
      const result = await storx.from<NoteRecord>("notes").insert({
        title: String(body.title ?? ""),
        content: body.content ? String(body.content) : null,
        tag: body.tag ? String(body.tag) : null,
        pinned: Boolean(body.pinned),
      });
      sendJson(result.error ? 400 : 201, result);
      return;
    }

    // Update note
    if (req.method === "PATCH" && url.pathname.startsWith("/api/notes/")) {
      const id = url.pathname.slice("/api/notes/".length);
      const body = await readJsonBody(req);
      const result = await storx.from<NoteRecord>("notes").update(body).eq("id", id);
      sendJson(result.error ? 400 : 200, result);
      return;
    }

    // Delete note
    if (req.method === "DELETE" && url.pathname.startsWith("/api/notes/")) {
      const id = url.pathname.slice("/api/notes/".length);
      const result = await storx.from<NoteRecord>("notes").delete().eq("id", id);
      sendJson(result.error ? 400 : 200, result);
      return;
    }

    sendJson(404, { data: null, error: { message: "Not found" } });
  } catch (err) {
    sendJson(500, {
      data: null,
      error: { message: err instanceof Error ? err.message : "Server error" },
    });
  }
});

server.listen(PORT, () => {
  console.log(`StorX Notes Example running at http://localhost:${PORT}`);
});
