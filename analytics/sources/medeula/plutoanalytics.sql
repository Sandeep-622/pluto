WITH raw AS (
    SELECT
        queryDate,
        queryKey,
        userId,
        createdAt,
        messageId,
        sessionId,
        conversationId,
        role,
        ageBand,
        COALESCE(isFirstQuery, FALSE) AS "isFirstQuery",
        daysSinceFirstSeen,
        COALESCE(includeWeb, FALSE) AS "includeWeb",
        questionLength,
        historyCount,
        status,
        durationMs,
        timeToFirstTokenMs,
        COALESCE(bookHits, 0) AS "bookHits",
        COALESCE(webHits, 0) AS "webHits",
        COALESCE(noEvidence, FALSE) AS "noEvidence",
        COALESCE(answerChars, 0) AS "answerChars",
        errorSections,
        COALESCE(inputTokens, 0) AS "inputTokens",
        COALESCE(outputTokens, 0) AS "outputTokens",
        COALESCE(inputTokens, 0) + COALESCE(outputTokens, 0) AS "totalTokens",
        deployment
    FROM read_csv(
        'data/plutoanalytics.csv',
        header = true,
        nullstr = '',
        columns = {
            'queryDate': 'DATE',
            'queryKey': 'VARCHAR',
            'userId': 'VARCHAR',
            'createdAt': 'TIMESTAMPTZ',
            'messageId': 'VARCHAR',
            'sessionId': 'VARCHAR',
            'conversationId': 'VARCHAR',
            'role': 'VARCHAR',
            'ageBand': 'VARCHAR',
            'isFirstQuery': 'BOOLEAN',
            'daysSinceFirstSeen': 'BIGINT',
            'includeWeb': 'BOOLEAN',
            'questionLength': 'BIGINT',
            'historyCount': 'BIGINT',
            'status': 'VARCHAR',
            'durationMs': 'BIGINT',
            'timeToFirstTokenMs': 'BIGINT',
            'bookHits': 'BIGINT',
            'webHits': 'BIGINT',
            'noEvidence': 'BOOLEAN',
            'answerChars': 'BIGINT',
            'errorSections': 'VARCHAR',
            'inputTokens': 'BIGINT',
            'outputTokens': 'BIGINT',
            'deployment': 'VARCHAR'
        }
    )
)
SELECT * FROM raw
UNION ALL
SELECT DATE '1970-01-01', NULL, NULL, TIMESTAMPTZ '1970-01-01T00:00:00Z', NULL, NULL, NULL, NULL, NULL, FALSE, NULL, FALSE, NULL, NULL, NULL, NULL, NULL, 0, 0, FALSE, 0, NULL, 0, 0, 0, NULL
WHERE NOT EXISTS (SELECT 1 FROM raw)
