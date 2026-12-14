# StorX Notes App Example

A small, real Notes application powered by `@storx/sdk` and your Google Drive-backed StorX database.

## Setup Steps

1. **Create a Project in StorX**:
   Open `http://localhost:3000/projects` and create a project (e.g. `Notes App`).

2. **Create the `notes` Table**:
   Open your project → **Database** → **New** table:
   - Table Name: `notes`
   - Columns:
     - `id` (`uuid`, Primary Key)
     - `title` (`string`, NOT NULL)
     - `content` (`text`, Nullable)
     - `tag` (`string`, Nullable)
     - `pinned` (`boolean`, Nullable)

3. **Generate an API Key**:
   Open your project → **API Keys** → Generate a **Public (`pk_live_...`)** or **Secret (`sk_live_...`)** key and copy it.

4. **Run the Notes App**:
   ```powershell
   $env:STORX_API_KEY="pk_live_your_key_here"
   pnpm --filter @storx/notes-example dev
   ```
   Open `http://localhost:3005` in your browser! Every note you create, edit, pin, or delete is saved directly to your StorX database (and your Google Drive).
