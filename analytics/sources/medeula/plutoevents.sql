WITH raw AS (
    SELECT
        * REPLACE (COALESCE(includeWeb, FALSE) AS "includeWeb")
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
SELECT r.* FROM (VALUES (1)) _ LEFT JOIN raw r ON TRUE
