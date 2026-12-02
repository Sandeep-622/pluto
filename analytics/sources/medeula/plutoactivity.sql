WITH raw AS (
    SELECT
        * REPLACE (
            COALESCE(hadSession, FALSE) AS "hadSession",
            COALESCE(hadQuery, FALSE) AS "hadQuery"
        )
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
SELECT r.* FROM (VALUES (1)) _ LEFT JOIN raw r ON TRUE
