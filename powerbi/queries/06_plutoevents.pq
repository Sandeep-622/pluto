// Query name: plutoevents
// Fact table — one row per allow-listed UI event.
let
    Source = AzureStorage.Tables("https://" & StorageAccountName & ".table.core.windows.net"),
    TableData = Source{[Name="plutoevents"]}[Data],
    RenamedKeys = Table.RenameColumns(TableData, {{"PartitionKey", "eventDate"}, {"RowKey", "eventKey"}}),
    Expanded = Table.ExpandRecordColumn(
        RenamedKeys,
        "Content",
        {
            "userId",
            "sessionId",
            "eventName",
            "detail",
            "includeWeb",
            "createdAt"
        },
        {
            "userId",
            "sessionId",
            "eventName",
            "detail",
            "includeWeb",
            "createdAt"
        }
    ),
    KeepColumns = Table.SelectColumns(
        Expanded,
        {
            "eventDate",
            "eventKey",
            "userId",
            "sessionId",
            "eventName",
            "detail",
            "includeWeb",
            "createdAt"
        }
    ),
    Typed = Table.TransformColumnTypes(
        KeepColumns,
        {
            {"eventDate", type date},
            {"eventKey", type text},
            {"userId", type text},
            {"sessionId", type text},
            {"eventName", type text},
            {"detail", type text},
            {"includeWeb", type logical},
            {"createdAt", type datetimezone}
        },
        "en-US"
    )
in
    Typed
