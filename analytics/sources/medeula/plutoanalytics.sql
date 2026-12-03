WITH raw AS (
    SELECT
        * REPLACE (
            COALESCE(isFirstQuery, FALSE) AS "isFirstQuery",
            COALESCE(includeWeb, FALSE) AS "includeWeb",
            COALESCE(bookHits, 0) AS "bookHits",
            COALESCE(webHits, 0) AS "webHits",
            COALESCE(noEvidence, FALSE) AS "noEvidence",
            COALESCE(answerChars, 0) AS "answerChars",
            COALESCE(inputTokens, 0) AS "inputTokens",
            COALESCE(outputTokens, 0) AS "outputTokens"
        ),
        COALESCE(inputTokens, 0) + COALESCE(outputTokens, 0) AS "totalTokens"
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
SELECT r.* FROM (VALUES (1)) _ LEFT JOIN raw r ON TRUE
