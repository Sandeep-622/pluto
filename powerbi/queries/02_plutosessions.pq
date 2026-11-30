// Query name: plutosessions
// Fact table — one row per browser visit / session.
let
    Source = AzureStorage.Tables("https://" & StorageAccountName & ".table.core.windows.net"),
    TableData = Source{[Name="plutosessions"]}[Data],
    Expanded = Table.ExpandRecordColumn(
        TableData,
        "Content",
        {
            "userId",
            "sessionId",
            "startedAt",
            "startDate",
            "lastHeartbeatAt",
            "activeSeconds",
            "endedAt",
            "endReason",
            "isNewUser",
            "isReturningUser",
            "daysSinceLastVisit",
            "daysSinceFirstSeen",
            "role",
            "ageBand",
            "device",
            "locale",
            "timeZone"
        },
        {
            "userId",
            "sessionId",
            "startedAt",
            "startDate",
            "lastHeartbeatAt",
            "activeSeconds",
            "endedAt",
            "endReason",
            "isNewUser",
            "isReturningUser",
            "daysSinceLastVisit",
            "daysSinceFirstSeen",
            "role",
            "ageBand",
            "device",
            "locale",
            "timeZone"
        }
    ),
    KeepColumns = Table.SelectColumns(
        Expanded,
        {
            "userId",
            "sessionId",
            "startedAt",
            "startDate",
            "lastHeartbeatAt",
            "activeSeconds",
            "endedAt",
            "endReason",
            "isNewUser",
            "isReturningUser",
            "daysSinceLastVisit",
            "daysSinceFirstSeen",
            "role",
            "ageBand",
            "device",
            "locale",
            "timeZone"
        }
    ),
    Typed = Table.TransformColumnTypes(
        KeepColumns,
        {
            {"userId", type text},
            {"sessionId", type text},
            {"startedAt", type datetimezone},
            {"startDate", type date},
            {"lastHeartbeatAt", type datetimezone},
            {"activeSeconds", Int64.Type},
            {"endedAt", type datetimezone},
            {"endReason", type text},
            {"isNewUser", type logical},
            {"isReturningUser", type logical},
            {"daysSinceLastVisit", Int64.Type},
            {"daysSinceFirstSeen", Int64.Type},
            {"role", type text},
            {"ageBand", type text},
            {"device", type text},
            {"locale", type text},
            {"timeZone", type text}
        },
        "en-US"
    ),
    CleanBooleans = Table.ReplaceValue(Typed, null, false, Replacer.ReplaceValue, {"isNewUser", "isReturningUser"}),
    CleanActiveSeconds = Table.ReplaceValue(CleanBooleans, null, 0, Replacer.ReplaceValue, {"activeSeconds"})
in
    CleanActiveSeconds
