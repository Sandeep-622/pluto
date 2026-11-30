// Query name: plutousers
// Dimension table — one row per unique user (primary key: userId).
let
    Source = AzureStorage.Tables("https://" & StorageAccountName & ".table.core.windows.net"),
    TableData = Source{[Name="plutousers"]}[Data],
    Expanded = Table.ExpandRecordColumn(
        TableData,
        "Content",
        {
            "userId",
            "userEmail",
            "role",
            "ageBand",
            "profileCompletedAt",
            "profileUpdatedAt",
            "firstSeenAt",
            "firstSeenDate",
            "lastSessionAt",
            "lastSessionDate",
            "firstQueryAt",
            "device",
            "locale",
            "timeZone"
        },
        {
            "userId",
            "userEmail",
            "role",
            "ageBand",
            "profileCompletedAt",
            "profileUpdatedAt",
            "firstSeenAt",
            "firstSeenDate",
            "lastSessionAt",
            "lastSessionDate",
            "firstQueryAt",
            "device",
            "locale",
            "timeZone"
        }
    ),
    KeepColumns = Table.SelectColumns(
        Expanded,
        {
            "userId",
            "userEmail",
            "role",
            "ageBand",
            "profileCompletedAt",
            "profileUpdatedAt",
            "firstSeenAt",
            "firstSeenDate",
            "lastSessionAt",
            "lastSessionDate",
            "firstQueryAt",
            "device",
            "locale",
            "timeZone"
        }
    ),
    Typed = Table.TransformColumnTypes(
        KeepColumns,
        {
            {"userId", type text},
            {"userEmail", type text},
            {"role", type text},
            {"ageBand", type text},
            {"profileCompletedAt", type datetimezone},
            {"profileUpdatedAt", type datetimezone},
            {"firstSeenAt", type datetimezone},
            {"firstSeenDate", type date},
            {"lastSessionAt", type datetimezone},
            {"lastSessionDate", type date},
            {"firstQueryAt", type datetimezone},
            {"device", type text},
            {"locale", type text},
            {"timeZone", type text}
        },
        "en-US"
    ),
    AddProfileCompleted = Table.AddColumn(
        Typed,
        "hasCompletedProfile",
        each [role] <> null and [ageBand] <> null,
        type logical
    ),
    Deduplicated = Table.Distinct(AddProfileCompleted, {"userId"})
in
    Deduplicated
