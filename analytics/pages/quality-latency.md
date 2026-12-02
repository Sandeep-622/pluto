---
title: Answer Quality, Latency & Tokens
---

```sql quality_kpis
SELECT
    COUNT("userId") AS queries,
    CAST(SUM(CASE WHEN "includeWeb" THEN 1 ELSE 0 END) AS DOUBLE) / NULLIF(COUNT("userId"), 0) AS web_share,
    CAST(SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS DOUBLE) / NULLIF(COUNT("userId"), 0) AS error_rate,
    CAST(SUM(CASE WHEN status = 'aborted' THEN 1 ELSE 0 END) AS DOUBLE) / NULLIF(COUNT("userId"), 0) AS abort_rate,
    AVG("durationMs") / 1000.0 AS avg_duration_sec,
    PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY "durationMs") / 1000.0 AS p95_duration_sec,
    PERCENTILE_CONT(0.50) WITHIN GROUP (ORDER BY "timeToFirstTokenMs") / 1000.0 AS median_ttft_sec,
    PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY "timeToFirstTokenMs") / 1000.0 AS p95_ttft_sec,
    SUM("totalTokens") AS total_tokens,
    AVG("totalTokens") AS avg_tokens_per_query
FROM medeula.plutoanalytics
WHERE "userId" IS NOT NULL
```

<BigValue data={quality_kpis} value=web_share title="Web Search Share" fmt=pct1 />
<BigValue data={quality_kpis} value=error_rate title="Error Rate" fmt=pct1 />
<BigValue data={quality_kpis} value=abort_rate title="Abort Rate" fmt=pct1 />
<BigValue data={quality_kpis} value=avg_duration_sec title="Avg Duration (s)" fmt=num2 />
<BigValue data={quality_kpis} value=p95_duration_sec title="P95 Duration (s)" fmt=num2 />
<BigValue data={quality_kpis} value=median_ttft_sec title="Median TTFT (s)" fmt=num2 />
<BigValue data={quality_kpis} value=p95_ttft_sec title="P95 TTFT (s)" fmt=num2 />
<BigValue data={quality_kpis} value=total_tokens title="Total Tokens" fmt=num0 />

## Feedback Breakdown & Reasons

```sql feedback_reasons
SELECT
    feedback,
    COALESCE(reason, '(none)') AS reason,
    COUNT("userId") AS votes
FROM medeula.plutofeedback
WHERE "userId" IS NOT NULL
GROUP BY 1, 2
ORDER BY votes DESC
```

{#if feedback_reasons.length > 0}
<DataTable data={feedback_reasons} />
{:else}

*No feedback votes recorded yet.*

{/if}

## Feedback vs Answer Latency & Book Hits

```sql feedback_correlation
SELECT
    f.feedback,
    COUNT(f."userId") AS rated_answers,
    AVG(q."durationMs") / 1000.0 AS avg_duration_sec,
    AVG(q."bookHits") AS avg_book_hits,
    AVG(q."webHits") AS avg_web_hits
FROM medeula.plutofeedback f
LEFT JOIN medeula.plutoanalytics q ON f."messageId" = q."messageId" AND q."userId" IS NOT NULL
WHERE f."userId" IS NOT NULL
GROUP BY 1
ORDER BY 1
```

{#if feedback_correlation.length > 0}
<DataTable data={feedback_correlation} />
{:else}

*No feedback correlation data yet.*

{/if}

## Daily Token Usage

```sql daily_tokens
SELECT
    "queryDate" AS day,
    SUM("inputTokens") AS input_tokens,
    SUM("outputTokens") AS output_tokens
FROM medeula.plutoanalytics
WHERE "userId" IS NOT NULL
GROUP BY 1
ORDER BY 1
```

{#if daily_tokens.length > 0}
<BarChart
  data={daily_tokens}
  x=day
  y={['input_tokens', 'output_tokens']}
  title="Input vs Output Tokens per Day"
/>
{:else}

*No token usage recorded yet.*

{/if}
