// Query name: Date
// Calendar dimension table (UTC) — works identically in Power BI Desktop and Power BI Service Dataflows.
// Mark this table as a Date Table on the [Date] column in your semantic model.
let
    StartDate = #date(2026, 1, 1),
    EndDate = Date.AddDays(Date.From(DateTimeZone.UtcNow()), 30),
    DayCount = Duration.Days(EndDate - StartDate) + 1,
    DateList = List.Dates(StartDate, DayCount, #duration(1, 0, 0, 0)),
    ToTable = Table.FromList(DateList, Splitter.SplitByNothing(), {"Date"}, null, ExtraValues.Error),
    TypedDate = Table.TransformColumnTypes(ToTable, {{"Date", type date}}),
    AddYear = Table.AddColumn(TypedDate, "Year", each Date.Year([Date]), Int64.Type),
    AddMonthNumber = Table.AddColumn(AddYear, "MonthNumber", each Date.Month([Date]), Int64.Type),
    AddMonthName = Table.AddColumn(AddMonthNumber, "MonthName", each Date.MonthName([Date], "en-US"), type text),
    AddYearMonth = Table.AddColumn(AddMonthName, "YearMonth", each Date.ToText([Date], "yyyy-MM", "en-US"), type text),
    AddWeekStart = Table.AddColumn(AddYearMonth, "WeekStart", each Date.StartOfWeek([Date], Day.Monday), type date),
    AddDayOfWeek = Table.AddColumn(AddWeekStart, "DayOfWeek", each Date.DayOfWeek([Date], Day.Monday) + 1, Int64.Type),
    AddDayName = Table.AddColumn(AddDayOfWeek, "DayName", each Date.DayOfWeekName([Date], "en-US"), type text),
    AddIsWeekend = Table.AddColumn(AddDayName, "IsWeekend", each [DayOfWeek] >= 6, type logical)
in
    AddIsWeekend
