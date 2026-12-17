import { Alert } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as XLSX from 'xlsx';

/**
 * Builds an .xlsx workbook from an array of { name, rows } sheets and opens
 * the native share sheet.
 */
export async function shareExcelSheets(sheets, filename) {
  try {
    const wb = XLSX.utils.book_new();
    sheets.forEach(({ name, rows }) => {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), name);
    });
    const bytes = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
    const file = new File(Paths.cache, filename);
    file.create({ overwrite: true });
    file.write(bytes);
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      dialogTitle: filename,
    });
  } catch {
    Alert.alert('Error', 'Could not generate Excel file');
  }
}
