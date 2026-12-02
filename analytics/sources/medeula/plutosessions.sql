WITH raw AS (
    SELECT
        * REPLACE (
            COALESCE(activeSeconds, 0) AS "activeSeconds",
            COALESCE(isNewUser, FALSE) AS "isNewUser",
            COALESCE(isReturningUser, FALSE) AS "isReturningUser"
        )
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
SELECT r.* FROM (VALUES (1)) _ LEFT JOIN raw r ON TRUE
