---
title: Retention & User Segments
---

```sql retention_summary
WITH user_days AS (
    SELECT
        "userId",
        MAX(CASE WHEN "daysSinceFirstSeen" = 0 THEN 1 ELSE 0 END) AS d0,
        MAX(CASE WHEN "daysSinceFirstSeen" = 1 THEN 1 ELSE 0 END) AS d1,
        MAX(CASE WHEN "daysSinceFirstSeen" = 7 THEN 1 ELSE 0 END) AS d7,
        MAX(CASE WHEN "daysSinceFirstSeen" = 30 THEN 1 ELSE 0 END) AS d30
    FROM medeula.plutoactivity
    WHERE "userId" IS NOT NULL
    GROUP BY 1
)
SELECT
    AVG(d1) FILTER (WHERE d0 = 1) AS d1_retention,
    AVG(d7) FILTER (WHERE d0 = 1) AS d7_retention,
    AVG(d30) FILTER (WHERE d0 = 1) AS d30_retention
FROM user_days
```

```sql session_summary
SELECT
    COUNT("userId") AS total_sessions,
    AVG("activeSeconds") / 60.0 AS avg_active_minutes,
    AVG(CASE WHEN "isReturningUser" THEN 1.0 ELSE 0.0 END) AS returning_session_rate
FROM medeula.plutosessions
WHERE "userId" IS NOT NULL
```

<BigValue data={retention_summary} value=d1_retention title="D1 Retention" fmt=pct1 />
<BigValue data={retention_summary} value=d7_retention title="D7 Retention" fmt=pct1 />
<BigValue data={retention_summary} value=d30_retention title="D30 Retention" fmt=pct1 />
<BigValue data={session_summary} value=total_sessions title="Sessions" />
<BigValue data={session_summary} value=avg_active_minutes title="Avg Active Min / Session" fmt=num1 />
<BigValue data={session_summary} value=returning_session_rate title="Returning Session Rate" fmt=pct1 />

## Users & Queries by Role

```sql role_breakdown
SELECT
    COALESCE(u.role, '(incomplete)') AS role,
    COUNT(DISTINCT u."userId") AS users,
    COUNT(q."queryKey") AS queries,
    COUNT(q."queryKey") * 1.0 / NULLIF(COUNT(DISTINCT u."userId"), 0) AS queries_per_user
FROM medeula.plutousers u
LEFT JOIN medeula.plutoanalytics q ON u."userId" = q."userId" AND q."userId" IS NOT NULL
WHERE u."userId" IS NOT NULL
GROUP BY 1
ORDER BY users DESC, queries DESC
```

{#if role_breakdown.length > 0}
<BarChart data={role_breakdown} x=role y={['users', 'queries']} swapXY=true title="Users & Queries by Role" />
{:else}

*No user profile data yet.*

{/if}

## Users by Age Band & Device

```sql age_device
SELECT
    COALESCE("ageBand", '(incomplete)') AS age_band,
    COALESCE(device, 'unknown') AS device,
    COUNT(DISTINCT "userId") AS users
FROM medeula.plutousers
WHERE "userId" IS NOT NULL
GROUP BY 1, 2
ORDER BY users DESC
```

{#if age_device.length > 0}
<DataTable data={age_device} />
{:else}

*No age/device data yet.*

{/if}

## Recent UI Events

```sql event_counts
SELECT
    "eventName" AS event_name,
    COUNT("userId") AS events,
    COUNT(DISTINCT "userId") AS unique_users
FROM medeula.plutoevents
WHERE "userId" IS NOT NULL
GROUP BY 1
ORDER BY events DESC
```

{#if event_counts.length > 0}
<BarChart data={event_counts} x=event_name y=events swapXY=true title="UI Events" />
{:else}

*No UI events recorded yet.*

{/if}
