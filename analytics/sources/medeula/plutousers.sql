WITH raw AS (
    SELECT
        *,
        (role IS NOT NULL AND ageBand IS NOT NULL) AS "hasCompletedProfile"
    FROM read_csv(
        'data/plutousers.csv',
        header = true,
        nullstr = '',
        columns = {
            'userId': 'VARCHAR',
            'userEmail': 'VARCHAR',
            'role': 'VARCHAR',
            'ageBand': 'VARCHAR',
            'profileCompletedAt': 'TIMESTAMPTZ',
            'profileUpdatedAt': 'TIMESTAMPTZ',
            'firstSeenAt': 'TIMESTAMPTZ',
            'firstSeenDate': 'DATE',
            'lastSessionAt': 'TIMESTAMPTZ',
            'lastSessionDate': 'DATE',
            'firstQueryAt': 'TIMESTAMPTZ',
            'device': 'VARCHAR',
            'locale': 'VARCHAR',
            'timeZone': 'VARCHAR'
        }
    )
    QUALIFY ROW_NUMBER() OVER (PARTITION BY userId ORDER BY lastSessionAt DESC NULLS LAST) = 1
)
SELECT r.* FROM (VALUES (1)) _ LEFT JOIN raw r ON TRUE
