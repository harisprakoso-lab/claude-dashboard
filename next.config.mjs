/** @type {import('next').NextConfig} */
export default {
  poweredByHeader: false,
  // Library pembuat/pembaca file dijalankan apa adanya di Node (tidak di-bundle).
  serverExternalPackages: ['pptxgenjs', '@electric-sql/pglite', 'pdfkit', 'docx', 'exceljs', 'mammoth', 'jszip'],
};
