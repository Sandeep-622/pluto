WITH raw AS (
    SELECT
        * REPLACE (
            COALESCE(changeCount, 0) AS "changeCount",
            COALESCE(includeWeb, FALSE) AS "includeWeb"
        )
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
SELECT r.* FROM (VALUES (1)) _ LEFT JOIN raw r ON TRUE
