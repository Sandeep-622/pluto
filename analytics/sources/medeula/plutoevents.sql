WITH raw AS (
    SELECT
        eventDate,
        eventKey,
        userId,
        sessionId,
        eventName,
        detail,
        COALESCE(includeWeb, FALSE) AS "includeWeb",
        createdAt
    FROM read_csv(
        'data/plutoevents.csv',
        header = true,
        nullstr = '',
        columns = {
            'eventDate': 'DATE',
            'eventKey': 'VARCHAR',
            'userId': 'VARCHAR',
            'sessionId': 'VARCHAR',
            'eventName': 'VARCHAR',
            'detail': 'VARCHAR',
            'includeWeb': 'BOOLEAN',
            'createdAt': 'TIMESTAMPTZ'
        }
    )
)
SELECT * FROM raw
UNION ALL
SELECT DATE '1970-01-01', NULL, NULL, NULL, NULL, NULL, FALSE, TIMESTAMPTZ '1970-01-01T00:00:00Z'
WHERE NOT EXISTS (SELECT 1 FROM raw)
