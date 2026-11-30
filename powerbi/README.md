# Power BI Integration (Medeula Analytics)

Portable Power Query M scripts and DAX measures for connecting **Azure Table Storage** (`plutousers`, `plutosessions`, `plutoactivity`, `plutoanalytics`, `plutofeedback`, `plutoevents`) to **Power BI Desktop (Windows)** or **Power BI Service / Dataflows in the browser (macOS & Windows)**.

---

## Step 1: One-Time Azure Preparation

1. **Set a permanent `ANALYTICS_HASH_SALT`** in your Azure Function App settings before real user traffic starts. Changing this salt later re-hashes every `userId` and splits user retention cohorts.
2. **Pre-create all six tables** so Power BI does not fail with `404` on tables that have not received their first write yet:
   ```bash
   npm --prefix api run analytics:init
   ```
   *(Uses `ANALYTICS_STORAGE_CONNECTION_STRING`, falling back to `AzureWebJobsStorage` from `api/.env`.)*
3. **Create a read-only Table SAS (recommended)** instead of sharing the full Storage Account key with Power BI:
   ```bash
   az storage account generate-sas \
     --account-name YOUR_STORAGE_ACCOUNT_NAME \
     --services t \
     --resource-types sco \
     --permissions rl \
     --expiry 2027-12-31T23:59:59Z \
     --https-only \
     --output tsv
   ```
   Alternatively, you can authenticate with the Storage Account key if only admins access the Power BI workspace.

---

## Step 2: Load the Queries (Pick Your Environment)

All queries in `powerbi/queries/` use standard Power Query M (`AzureStorage.Tables`) and hardcode the full column list so optional fields stripped by `clean()` (such as `reason`, `endedAt`, `timeToFirstTokenMs`, `role`, `ageBand`) safely expand as `null` even on empty or sparse tables.

### Track A — Power BI Service in Browser (macOS / Linux / Windows)

1. Open [app.powerbi.com](https://app.powerbi.com) → select your workspace → **New item** → **Dataflow** (Gen1 or Gen2) → **Define new tables** → **Blank query**.
2. Create the parameter query first:
   - Paste `powerbi/queries/00_StorageAccountName.pq`, name it **`StorageAccountName`**, and replace `YOUR_STORAGE_ACCOUNT_NAME` with your Azure Storage Account name.
3. Add 7 more **Blank queries**, pasting each file and giving it the exact query name:
   - `powerbi/queries/01_plutousers.pq` → **`plutousers`**
   - `powerbi/queries/02_plutosessions.pq` → **`plutosessions`**
   - `powerbi/queries/03_plutoactivity.pq` → **`plutoactivity`**
   - `powerbi/queries/04_plutoanalytics.pq` → **`plutoanalytics`**
   - `powerbi/queries/05_plutofeedback.pq` → **`plutofeedback`**
   - `powerbi/queries/06_plutoevents.pq` → **`plutoevents`**
   - `powerbi/queries/07_Date.pq` → **`Date`**
4. When prompted to configure connection credentials for `https://<account>.table.core.windows.net`, enter your **Account key** (or SAS credentials).
5. **Save & refresh** the Dataflow, then set a scheduled refresh (e.g., hourly or daily).
6. In the workspace, create a **Semantic model** from the Dataflow (or connect Power BI Desktop to the Dataflow) and configure the relationships and DAX measures below.

### Track B — Power BI Desktop (Windows)

1. Open **Power BI Desktop** → **Home → Transform data** (Power Query Editor).
2. Create the **`StorageAccountName`** parameter: **New Source → Blank Query → Advanced Editor**, paste `powerbi/queries/00_StorageAccountName.pq`, rename to `StorageAccountName`, and set your real Storage Account name.
3. For each of `01_plutousers.pq` through `07_Date.pq`, click **New Source → Blank Query → Advanced Editor**, paste the file contents, and rename the query to match the table name (`plutousers`, `plutosessions`, `plutoactivity`, `plutoanalytics`, `plutofeedback`, `plutoevents`, `Date`).
4. Enter your Azure Storage Account Key when prompted, then click **Close & Apply**.
5. Publish to Power BI Service and enable **Scheduled refresh** (Import mode).

---

## Step 3: Semantic Model Relationships

Mark **`Date`** as the model's Date Table using `Date[Date]`.

### Active Relationships (Star Schema — Single-Direction, Many-to-One)

| From (Fact) | To (Dimension) | Cardinality | Active |
|---|---|---|---|
| `plutosessions[userId]` | `plutousers[userId]` | Many-to-One | Yes |
| `plutoactivity[userId]` | `plutousers[userId]` | Many-to-One | Yes |
| `plutoanalytics[userId]` | `plutousers[userId]` | Many-to-One | Yes |
| `plutofeedback[userId]` | `plutousers[userId]` | Many-to-One | Yes |
| `plutoevents[userId]` | `plutousers[userId]` | Many-to-One | Yes |
| `plutoactivity[activityDate]` | `Date[Date]` | Many-to-One | Yes |
| `plutoanalytics[queryDate]` | `Date[Date]` | Many-to-One | Yes |
| `plutosessions[startDate]` | `Date[Date]` | Many-to-One | Yes |
| `plutofeedback[date]` | `Date[Date]` | Many-to-One | Yes |
| `plutoevents[eventDate]` | `Date[Date]` | Many-to-One | Yes |

### Inactive Relationships (Avoids Ambiguous Filter Paths)

| From | To | Cardinality | Active | Used By |
|---|---|---|---|---|
| `plutofeedback[messageId]` | `plutoanalytics[messageId]` | Many-to-One | **No** | `Avg Duration (ms) - Not Helpful Answers`, `Avg Book Hits - Not Helpful Answers` |
| `plutousers[firstSeenDate]` | `Date[Date]` | Many-to-One | **No** | `New Users` |

> **Why inactive?** Both `plutoanalytics` and `plutofeedback` already connect to `plutousers` and `Date`. Making `messageId` or `firstSeenDate` active would create a filter cycle that Power BI rejects. Keeping them inactive and calling `USERELATIONSHIP(...)` inside specific measures keeps every visual unambiguous.

---

## Step 4: Add DAX Measures & Build Dashboard Pages

Paste the measures from `powerbi/measures.dax` into a dedicated `Metrics` measure table.

### Recommended 3-Page Report Layout
1. **Overview & Growth**: KPI cards (`Active Users (DAU)`, `New Users`, `Queries`, `Helpful Rate`, `Avg Active Minutes / Session`), daily `Queries` & `DAU` trend by `Date[Date]`, breakdown by `plutousers[role]` and `plutousers[ageBand]`.
2. **AI Quality & Feedback**: `Helpful Rate`, `No-Evidence Rate`, `Error Rate`, `Abort Rate`, bar chart of `plutofeedback[reason]` (for `not_helpful`), `Book-Only Share` vs `Web Search Share`, and `Avg Duration (ms) - Not Helpful Answers`.
3. **Retention, Latency & Tokens**: `D1 Retention` / `D7 Retention` / `D30 Retention` (sliced by `role` or `ageBand`, **not** `Date[Date]`), `Median TTFT (sec)`, `P95 Duration (sec)`, `Total Input Tokens`, `Total Output Tokens`, and `Avg Tokens / Query` by `plutoanalytics[deployment]`.

---

## Scale Note

Azure Table Storage uses **Import mode** in Power BI and reads the full table on each scheduled refresh. This is fast and essentially free up to ~50k–100k rows. If table volume grows beyond that and scheduled refreshes slow down, add a nightly export job into Azure SQL Database or Fabric Lakehouse and repoint only the 6 queries in `powerbi/queries/`.
