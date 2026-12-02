WITH raw AS (
    SELECT
        userId,
        userEmail,
        role,
        ageBand,
        profileCompletedAt,
        profileUpdatedAt,
        firstSeenAt,
        firstSeenDate,
        lastSessionAt,
        lastSessionDate,
        firstQueryAt,
        device,
        locale,
        timeZone,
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
SELECT * FROM raw
UNION ALL
SELECT NULL, NULL, NULL, NULL, TIMESTAMPTZ '1970-01-01T00:00:00Z', TIMESTAMPTZ '1970-01-01T00:00:00Z', TIMESTAMPTZ '1970-01-01T00:00:00Z', DATE '1970-01-01', TIMESTAMPTZ '1970-01-01T00:00:00Z', DATE '1970-01-01', TIMESTAMPTZ '1970-01-01T00:00:00Z', NULL, NULL, NULL, FALSE
WHERE NOT EXISTS (SELECT 1 FROM raw)
