WITH raw AS (
    SELECT
        userId,
        sessionId,
        startedAt,
        startDate,
        lastHeartbeatAt,
        COALESCE(activeSeconds, 0) AS "activeSeconds",
        endedAt,
        endReason,
        COALESCE(isNewUser, FALSE) AS "isNewUser",
        COALESCE(isReturningUser, FALSE) AS "isReturningUser",
        daysSinceLastVisit,
        daysSinceFirstSeen,
        role,
        ageBand,
        device,
        locale,
        timeZone
    FROM read_csv(
        'data/plutosessions.csv',
        header = true,
        nullstr = '',
        columns = {
            'userId': 'VARCHAR',
            'sessionId': 'VARCHAR',
            'startedAt': 'TIMESTAMPTZ',
            'startDate': 'DATE',
            'lastHeartbeatAt': 'TIMESTAMPTZ',
            'activeSeconds': 'BIGINT',
            'endedAt': 'TIMESTAMPTZ',
            'endReason': 'VARCHAR',
            'isNewUser': 'BOOLEAN',
            'isReturningUser': 'BOOLEAN',
            'daysSinceLastVisit': 'BIGINT',
            'daysSinceFirstSeen': 'BIGINT',
            'role': 'VARCHAR',
            'ageBand': 'VARCHAR',
            'device': 'VARCHAR',
            'locale': 'VARCHAR',
            'timeZone': 'VARCHAR'
        }
    )
)
SELECT * FROM raw
UNION ALL
SELECT NULL, NULL, TIMESTAMPTZ '1970-01-01T00:00:00Z', DATE '1970-01-01', TIMESTAMPTZ '1970-01-01T00:00:00Z', 0, TIMESTAMPTZ '1970-01-01T00:00:00Z', NULL, FALSE, FALSE, NULL, NULL, NULL, NULL, NULL, NULL, NULL
WHERE NOT EXISTS (SELECT 1 FROM raw)
