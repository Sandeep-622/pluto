// Query name: plutofeedback
// Fact table — one row per rated answer (latest vote kept; joinable to plutoanalytics via messageId).
let
    Source = AzureStorage.Tables("https://" & StorageAccountName & ".table.core.windows.net"),
    TableData = Source{[Name="plutofeedback"]}[Data],
    Expanded = Table.ExpandRecordColumn(
        TableData,
        "Content",
        {
            "userId",
            "messageId",
            "sessionId",
            "conversationId",
            "feedback",
            "reason",
            "previousFeedback",
            "changeCount",
            "includeWeb",
            "role",
            "ageBand",
            "date",
            "createdAt",
            "updatedAt"
        },
        {
            "userId",
            "messageId",
            "sessionId",
            "conversationId",
            "feedback",
            "reason",
            "previousFeedback",
            "changeCount",
            "includeWeb",
            "role",
            "ageBand",
            "date",
            "createdAt",
            "updatedAt"
        }
    ),
    KeepColumns = Table.SelectColumns(
        Expanded,
        {
            "userId",
            "messageId",
            "sessionId",
            "conversationId",
            "feedback",
            "reason",
            "previousFeedback",
            "changeCount",
            "includeWeb",
            "role",
            "ageBand",
            "date",
            "createdAt",
            "updatedAt"
        }
    ),
    Typed = Table.TransformColumnTypes(
        KeepColumns,
        {
            {"userId", type text},
            {"messageId", type text},
            {"sessionId", type text},
            {"conversationId", type text},
            {"feedback", type text},
            {"reason", type text},
            {"previousFeedback", type text},
            {"changeCount", Int64.Type},
            {"includeWeb", type logical},
            {"role", type text},
            {"ageBand", type text},
            {"date", type date},
            {"createdAt", type datetimezone},
            {"updatedAt", type datetimezone}
        },
        "en-US"
    ),
    CleanDefaults = Table.ReplaceValue(Typed, null, false, Replacer.ReplaceValue, {"includeWeb"}),
    CleanChanges = Table.ReplaceValue(CleanDefaults, null, 0, Replacer.ReplaceValue, {"changeCount"})
in
    CleanChanges
