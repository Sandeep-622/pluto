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

```sql user_kpis
SELECT
    COUNT(DISTINCT "userId") AS all_users,
    AVG(CASE WHEN "hasCompletedProfile" THEN 1.0 ELSE 0.0 END) AS profile_completion_rate
FROM medeula.plutousers
WHERE "userId" IS NOT NULL
  AND COALESCE(role, '(incomplete)') IN ${inputs.role_filter.value}
```

```sql query_kpis
SELECT
    COUNT("userId") AS total_queries,
    AVG(CASE WHEN "noEvidence" THEN 1.0 ELSE 0.0 END) AS no_evidence_rate
FROM medeula.plutoanalytics
WHERE "userId" IS NOT NULL
  AND COALESCE(role, '(incomplete)') IN ${inputs.role_filter.value}
```

```sql feedback_kpis
SELECT AVG(CASE WHEN feedback = 'helpful' THEN 1.0 ELSE 0.0 END) AS helpful_rate
FROM medeula.plutofeedback
WHERE "userId" IS NOT NULL
  AND COALESCE(role, '(incomplete)') IN ${inputs.role_filter.value}
```

```sql active_window_kpis
WITH max_day AS (
    SELECT COALESCE(MAX("activityDate"), CURRENT_DATE) AS latest_date
    FROM medeula.plutoactivity
    WHERE "userId" IS NOT NULL
)
SELECT
    COUNT(DISTINCT a."userId") FILTER (WHERE a."activityDate" = m.latest_date) AS latest_dau,
    COUNT(DISTINCT a."userId") FILTER (WHERE a."activityDate" > m.latest_date - INTERVAL '7 days') AS wau,
    COUNT(DISTINCT a."userId") FILTER (WHERE a."activityDate" > m.latest_date - INTERVAL '30 days') AS mau
FROM medeula.plutoactivity a
CROSS JOIN max_day m
WHERE a."userId" IS NOT NULL
  AND COALESCE(a.role, '(incomplete)') IN ${inputs.role_filter.value}
```

<BigValue data={user_kpis} value=all_users title="Total Users" />
<BigValue data={active_window_kpis} value=latest_dau title="Latest DAU" />
<BigValue data={active_window_kpis} value=wau title="WAU (7d)" />
<BigValue data={active_window_kpis} value=mau title="MAU (30d)" />
<BigValue data={user_kpis} value=profile_completion_rate title="Profile Completion" fmt=pct1 />
<BigValue data={query_kpis} value=total_queries title="Total Queries" />
<BigValue data={feedback_kpis} value=helpful_rate title="Helpful Rate" fmt=pct1 />
<BigValue data={query_kpis} value=no_evidence_rate title="No-Evidence Rate" fmt=pct1 />

## Daily Active Users & New Users

```sql daily_users
SELECT
    day,
    COUNT(DISTINCT user_id) FILTER (WHERE kind = 'active') AS active_users,
    COUNT(DISTINCT user_id) FILTER (WHERE kind = 'new') AS new_users
FROM (
    SELECT "activityDate" AS day, "userId" AS user_id, 'active' AS kind
    FROM medeula.plutoactivity
    WHERE "userId" IS NOT NULL AND "activityDate" IS NOT NULL AND COALESCE(role, '(incomplete)') IN ${inputs.role_filter.value}
    UNION ALL
    SELECT "firstSeenDate" AS day, "userId" AS user_id, 'new' AS kind
    FROM medeula.plutousers
    WHERE "userId" IS NOT NULL AND "firstSeenDate" IS NOT NULL AND COALESCE(role, '(incomplete)') IN ${inputs.role_filter.value}
)
GROUP BY 1
ORDER BY 1
```

{#if daily_users.length > 0}
<LineChart data={daily_users} x=day y={['active_users', 'new_users']} title="DAU vs New Users" />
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
<BarChart data={daily_queries} x=day y=queries series=mode title="Queries per Day by Mode" />
{:else}

*No query data yet.*

{/if}
