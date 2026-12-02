WITH raw AS (
    SELECT
        userId,
        activityDate,
        lastActiveAt,
        daysSinceFirstSeen,
        role,
        ageBand,
        COALESCE(hadSession, FALSE) AS "hadSession",
        COALESCE(hadQuery, FALSE) AS "hadQuery"
    FROM read_csv(
        'data/plutoactivity.csv',
        header = true,
        nullstr = '',
        columns = {
            'userId': 'VARCHAR',
            'activityDate': 'DATE',
            'lastActiveAt': 'TIMESTAMPTZ',
            'daysSinceFirstSeen': 'BIGINT',
            'role': 'VARCHAR',
            'ageBand': 'VARCHAR',
            'hadSession': 'BOOLEAN',
            'hadQuery': 'BOOLEAN'
        }
    )
)
SELECT * FROM raw
UNION ALL
SELECT NULL, DATE '1970-01-01', TIMESTAMPTZ '1970-01-01T00:00:00Z', NULL, NULL, NULL, FALSE, FALSE
WHERE NOT EXISTS (SELECT 1 FROM raw)
