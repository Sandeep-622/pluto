WITH raw AS (
    SELECT
        userId,
        messageId,
        sessionId,
        conversationId,
        feedback,
        reason,
        previousFeedback,
        COALESCE(changeCount, 0) AS "changeCount",
        COALESCE(includeWeb, FALSE) AS "includeWeb",
        role,
        ageBand,
        date,
        createdAt,
        updatedAt
    FROM read_csv(
        'data/plutofeedback.csv',
        header = true,
        nullstr = '',
        columns = {
            'userId': 'VARCHAR',
            'messageId': 'VARCHAR',
            'sessionId': 'VARCHAR',
            'conversationId': 'VARCHAR',
            'feedback': 'VARCHAR',
            'reason': 'VARCHAR',
            'previousFeedback': 'VARCHAR',
            'changeCount': 'BIGINT',
            'includeWeb': 'BOOLEAN',
            'role': 'VARCHAR',
            'ageBand': 'VARCHAR',
            'date': 'DATE',
            'createdAt': 'TIMESTAMPTZ',
            'updatedAt': 'TIMESTAMPTZ'
        }
    )
)
SELECT * FROM raw
UNION ALL
SELECT NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, FALSE, NULL, NULL, DATE '1970-01-01', TIMESTAMPTZ '1970-01-01T00:00:00Z', TIMESTAMPTZ '1970-01-01T00:00:00Z'
WHERE NOT EXISTS (SELECT 1 FROM raw)
