---
title: Medeula Analytics Overview
---

```sql role_options
WITH roles AS (
    SELECT DISTINCT COALESCE(role, '(incomplete)') AS role
    FROM medeula.plutousers
    WHERE "userId" IS NOT NULL
)
SELECT role FROM roles
UNION ALL
SELECT '(none)' WHERE NOT EXISTS (SELECT 1 FROM roles)
ORDER BY role
```

<Dropdown
  data={role_options}
  name=role_filter
  value=role
  title="Role"
  multiple=true
  selectAllByDefault=true
/>

```sql kpis_summary
SELECT
    (SELECT COUNT(DISTINCT "userId") FROM medeula.plutousers WHERE "userId" IS NOT NULL AND COALESCE(role, '(incomplete)') IN ${inputs.role_filter.value}) AS all_users,
    CAST((SELECT COUNT(DISTINCT "userId") FROM medeula.plutousers WHERE "userId" IS NOT NULL AND "hasCompletedProfile" = TRUE AND COALESCE(role, '(incomplete)') IN ${inputs.role_filter.value}) AS DOUBLE)
      / NULLIF((SELECT COUNT(DISTINCT "userId") FROM medeula.plutousers WHERE "userId" IS NOT NULL AND COALESCE(role, '(incomplete)') IN ${inputs.role_filter.value}), 0) AS profile_completion_rate,
    (SELECT COUNT("userId") FROM medeula.plutoanalytics WHERE "userId" IS NOT NULL AND COALESCE(role, '(incomplete)') IN ${inputs.role_filter.value}) AS total_queries,
    CAST((SELECT COUNT("userId") FROM medeula.plutofeedback WHERE "userId" IS NOT NULL AND feedback = 'helpful' AND COALESCE(role, '(incomplete)') IN ${inputs.role_filter.value}) AS DOUBLE)
      / NULLIF((SELECT COUNT("userId") FROM medeula.plutofeedback WHERE "userId" IS NOT NULL AND COALESCE(role, '(incomplete)') IN ${inputs.role_filter.value}), 0) AS helpful_rate,
    CAST((SELECT COUNT("userId") FROM medeula.plutoanalytics WHERE "userId" IS NOT NULL AND "noEvidence" = TRUE AND COALESCE(role, '(incomplete)') IN ${inputs.role_filter.value}) AS DOUBLE)
      / NULLIF((SELECT COUNT("userId") FROM medeula.plutoanalytics WHERE "userId" IS NOT NULL AND COALESCE(role, '(incomplete)') IN ${inputs.role_filter.value}), 0) AS no_evidence_rate
```

```sql active_window_kpis
WITH max_day AS (
    SELECT COALESCE(MAX("activityDate"), CURRENT_DATE) AS latest_date
    FROM medeula.plutoactivity
    WHERE "userId" IS NOT NULL
)
SELECT
    COUNT(DISTINCT CASE WHEN a."activityDate" = m.latest_date THEN a."userId" END) AS latest_dau,
    COUNT(DISTINCT CASE WHEN a."activityDate" > m.latest_date - INTERVAL '7 days' THEN a."userId" END) AS wau,
    COUNT(DISTINCT CASE WHEN a."activityDate" > m.latest_date - INTERVAL '30 days' THEN a."userId" END) AS mau
FROM medeula.plutoactivity a
CROSS JOIN max_day m
WHERE a."userId" IS NOT NULL
  AND COALESCE(a.role, '(incomplete)') IN ${inputs.role_filter.value}
```

<BigValue data={kpis_summary} value=all_users title="Total Users" />
<BigValue data={active_window_kpis} value=latest_dau title="Latest DAU" />
<BigValue data={active_window_kpis} value=wau title="WAU (7d)" />
<BigValue data={active_window_kpis} value=mau title="MAU (30d)" />
<BigValue data={kpis_summary} value=profile_completion_rate title="Profile Completion" fmt=pct1 />
<BigValue data={kpis_summary} value=total_queries title="Total Queries" />
<BigValue data={kpis_summary} value=helpful_rate title="Helpful Rate" fmt=pct1 />
<BigValue data={kpis_summary} value=no_evidence_rate title="No-Evidence Rate" fmt=pct1 />

## Daily Active Users & New Users

```sql daily_users
WITH days AS (
    SELECT DISTINCT "activityDate" AS day FROM medeula.plutoactivity WHERE "userId" IS NOT NULL AND "activityDate" IS NOT NULL
    UNION
    SELECT DISTINCT "firstSeenDate" AS day FROM medeula.plutousers WHERE "userId" IS NOT NULL AND "firstSeenDate" IS NOT NULL
),
dau_by_day AS (
    SELECT "activityDate" AS day, COUNT(DISTINCT "userId") AS active_users
    FROM medeula.plutoactivity
    WHERE "userId" IS NOT NULL
      AND COALESCE(role, '(incomplete)') IN ${inputs.role_filter.value}
    GROUP BY 1
),
new_by_day AS (
    SELECT "firstSeenDate" AS day, COUNT(DISTINCT "userId") AS new_users
    FROM medeula.plutousers
    WHERE "userId" IS NOT NULL
      AND COALESCE(role, '(incomplete)') IN ${inputs.role_filter.value}
    GROUP BY 1
)
SELECT
    d.day,
    COALESCE(a.active_users, 0) AS active_users,
    COALESCE(n.new_users, 0) AS new_users
FROM days d
LEFT JOIN dau_by_day a ON d.day = a.day
LEFT JOIN new_by_day n ON d.day = n.day
ORDER BY d.day
```

{#if daily_users.length > 0}
<LineChart
  data={daily_users}
  x=day
  y={['active_users', 'new_users']}
  title="DAU vs New Users"
/>
{:else}

*No daily activity data yet.*

{/if}

## Daily Queries by Search Mode

```sql daily_queries
SELECT
    "queryDate" AS day,
    CASE WHEN "includeWeb" THEN 'Books + Web' ELSE 'Books Only' END AS mode,
    COUNT("userId") AS queries
FROM medeula.plutoanalytics
WHERE "userId" IS NOT NULL
  AND COALESCE(role, '(incomplete)') IN ${inputs.role_filter.value}
GROUP BY 1, 2
ORDER BY 1, 2
```

{#if daily_queries.length > 0}
<BarChart
  data={daily_queries}
  x=day
  y=queries
  series=mode
  title="Queries per Day by Mode"
/>
{:else}

*No query data yet.*

{/if}
