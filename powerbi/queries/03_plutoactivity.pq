// Query name: plutoactivity
// Fact table — one row per user per active UTC day (retention & DAU/WAU/MAU source).
let
    Source = AzureStorage.Tables("https://" & StorageAccountName & ".table.core.windows.net"),
    TableData = Source{[Name="plutoactivity"]}[Data],
    Expanded = Table.ExpandRecordColumn(
        TableData,
        "Content",
        {
            "userId",
            "activityDate",
            "lastActiveAt",
            "daysSinceFirstSeen",
            "role",
            "ageBand",
            "hadSession",
            "hadQuery"
        },
        {
            "userId",
            "activityDate",
            "lastActiveAt",
            "daysSinceFirstSeen",
            "role",
            "ageBand",
            "hadSession",
            "hadQuery"
        }
    ),
    KeepColumns = Table.SelectColumns(
        Expanded,
        {
            "userId",
            "activityDate",
            "lastActiveAt",
            "daysSinceFirstSeen",
            "role",
            "ageBand",
            "hadSession",
            "hadQuery"
        }
    ),
    Typed = Table.TransformColumnTypes(
        KeepColumns,
        {
            {"userId", type text},
            {"activityDate", type date},
            {"lastActiveAt", type datetimezone},
            {"daysSinceFirstSeen", Int64.Type},
            {"role", type text},
            {"ageBand", type text},
            {"hadSession", type logical},
            {"hadQuery", type logical}
        },
        "en-US"
    ),
    CleanFlags = Table.ReplaceValue(Typed, null, false, Replacer.ReplaceValue, {"hadSession", "hadQuery"})
in
    CleanFlags
