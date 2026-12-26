export default {
  id: 'excel-to-pdf',
  name: 'Excel to PDF',
  description: 'Turn Excel and OpenDocument spreadsheets (.xlsx, .ods) into a paginated PDF.',
  category: 'pdf',
  icon: 'table',
  order: 30,
  notes:
    'Best-effort layout, not a copy of what Excel prints. Formatted values, merged cells and basic cell styles are kept (.ods: values and merged cells only). Charts, pictures, comments, borders, conditional formatting, column widths and print settings are not. Formulas are not recalculated: the result saved in the file is used.',
}
