import * as XLSX from 'xlsx';
import type {
  AuditLogEntry,
  ClientStatus,
  ClientUser,
  Folder,
} from '../types';

export function downloadExcelTemplate(): void {
  const wb = XLSX.utils.book_new();

  const templateRows = [
    {
      Nombre: 'María Fernanda López',
      Correo: 'maria.lopez@empresa-ejemplo.com',
      Empresa: 'Comercializadora Norte',
      Telefono: '+52 55 1234 5678',
      Cargo: 'Gerente de Operaciones',
      Departamento: 'Operaciones',
      Ciudad: 'Ciudad de México',
      Pais: 'México',
      Direccion: 'Av. Reforma 250',
      Documento: 'ID-1001',
      DatoExtra1: 'Plan Corporativo',
      DatoExtra2: 'Sucursal Centro',
      DatoExtra3: 'Ref-01',
      Carpeta: 'Clientes',
      Estado: 'activo',
      Notas: 'Contacto principal',
    },
  ];

  const wsData = XLSX.utils.json_to_sheet(templateRows);
  wsData['!cols'] = [
    { wch: 24 },
    { wch: 30 },
    { wch: 22 },
    { wch: 18 },
    { wch: 22 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 26 },
    { wch: 16 },
    { wch: 20 },
    { wch: 20 },
    { wch: 20 },
    { wch: 26 },
    { wch: 12 },
    { wch: 30 },
  ];

  const instructionsRows = [
    { Campo: 'Nombre', Variable: '{{nombre}}', Descripcion: 'Nombre completo del usuario o contacto.' },
    { Campo: 'Correo', Variable: '{{correo}}', Descripcion: 'Dirección de correo electrónico válida.' },
    { Campo: 'Empresa', Variable: '{{empresa}}', Descripcion: 'Nombre de la empresa u organización.' },
    { Campo: 'Telefono', Variable: '{{telefono}}', Descripcion: 'Teléfono de contacto.' },
    { Campo: 'Cargo', Variable: '{{cargo}}', Descripcion: 'Puesto o cargo.' },
    { Campo: 'Departamento', Variable: '{{departamento}}', Descripcion: 'Área o departamento.' },
    { Campo: 'Ciudad', Variable: '{{ciudad}}', Descripcion: 'Ciudad o localidad.' },
    { Campo: 'Pais', Variable: '{{pais}}', Descripcion: 'País.' },
    { Campo: 'Direccion', Variable: '{{direccion}}', Descripcion: 'Dirección o domicilio.' },
    { Campo: 'Documento', Variable: '{{documento}}', Descripcion: 'Identificación, RFC, CURP, DNI o folio.' },
    { Campo: 'DatoExtra1', Variable: '{{extra1}}', Descripcion: 'Campo personalizado 1.' },
    { Campo: 'DatoExtra2', Variable: '{{extra2}}', Descripcion: 'Campo personalizado 2.' },
    { Campo: 'DatoExtra3', Variable: '{{extra3}}', Descripcion: 'Campo personalizado 3.' },
    { Campo: 'Carpeta', Variable: '—', Descripcion: 'Una o varias carpetas separadas por coma.' },
    { Campo: 'Estado', Variable: '—', Descripcion: 'activo, pendiente o inactivo.' },
    { Campo: 'Notas', Variable: '{{notas}}', Descripcion: 'Observaciones adicionales.' },
  ];

  const wsHelp = XLSX.utils.json_to_sheet(instructionsRows);
  wsHelp['!cols'] = [{ wch: 16 }, { wch: 18 }, { wch: 50 }];

  XLSX.utils.book_append_sheet(wb, wsData, 'Usuarios');
  XLSX.utils.book_append_sheet(wb, wsHelp, 'Instrucciones');
  XLSX.writeFile(wb, 'plantilla_usuarios.xlsx');
}

export function exportUsersToExcel(
  users: ClientUser[],
  folders: Folder[],
  filename = 'base_usuarios.xlsx',
): void {
  const folderMap = new Map(folders.map((f) => [f.id, f.name]));

  const rows = users.map((u) => {
    const folderNames = u.folderIds
      .map((id) => folderMap.get(id))
      .filter((name): name is string => Boolean(name));
    return {
      ID: u.id,
      Nombre: u.fullName,
      Correo: u.email,
      Empresa: u.company,
      Telefono: u.phone,
      Cargo: u.role,
      Departamento: u.department,
      Ciudad: u.city,
      Pais: u.country,
      Direccion: u.address,
      Documento: u.documentId,
      DatoExtra1: u.customField1,
      DatoExtra2: u.customField2,
      DatoExtra3: u.customField3,
      Carpeta: folderNames.length > 0 ? folderNames.join(', ') : 'Sin carpeta',
      Estado: u.status,
      Notas: u.notes,
      Actualizado: new Date(u.updatedAt).toLocaleString('es-ES'),
    };
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 24 },
    { wch: 30 },
    { wch: 22 },
    { wch: 18 },
    { wch: 22 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 26 },
    { wch: 16 },
    { wch: 20 },
    { wch: 20 },
    { wch: 20 },
    { wch: 24 },
    { wch: 12 },
    { wch: 30 },
    { wch: 20 },
  ];

  XLSX.utils.book_append_sheet(wb, ws, 'Clientes');
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportAuditLogsToExcel(logs: AuditLogEntry[]): void {
  const rows = logs.map((log) => ({
    'ID Auditoria': log.id,
    'Fecha y Hora': new Date(log.timestamp).toLocaleString('es-ES'),
    Timestamp_ISO: log.timestamp,
    Destinatario: log.recipientName,
    Correo: log.recipientEmail,
    Carpeta: log.folderName,
    'ID Plantilla': log.templateId,
    Plantilla: log.templateName,
    Estado:
      log.status === 'exito'
        ? 'Éxito'
        : log.status === 'en_transito'
          ? 'En tránsito'
          : 'Error',
    Intento: log.attempt,
    'Retraso (ms)': log.delayAppliedMs,
    'Codigo SMTP': log.checks.smtpCode,
    'Sintaxis Valida': log.checks.emailSyntaxValid ? 'Sí' : 'No',
    'Dominio Alcanzable': log.checks.domainReachable ? 'Sí' : 'No',
    'Variables Resueltas': log.checks.templateVariablesResolved ? 'Sí' : 'No',
    'Detalle de Error': log.errorMessage ?? '',
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 22 },
    { wch: 26 },
    { wch: 24 },
    { wch: 30 },
    { wch: 22 },
    { wch: 14 },
    { wch: 26 },
    { wch: 14 },
    { wch: 10 },
    { wch: 14 },
    { wch: 32 },
    { wch: 15 },
    { wch: 18 },
    { wch: 18 },
    { wch: 42 },
  ];

  XLSX.utils.book_append_sheet(wb, ws, 'Auditoria Interna');
  XLSX.writeFile(wb, `auditoria_envios_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

function normalizeHeaderKey(key: string): string {
  return key
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export async function parseUsersFromExcel(
  file: File,
): Promise<Array<Partial<ClientUser>>> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];

  const worksheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
    defval: '',
  });

  return rawRows
    .map((raw) => {
      const normalized = new Map<string, string>();
      for (const [k, v] of Object.entries(raw)) {
        normalized.set(normalizeHeaderKey(k), String(v ?? '').trim());
      }

      const pick = (...candidates: string[]): string => {
        for (const c of candidates) {
          const val = normalized.get(c);
          if (val !== undefined && val !== '') return val;
        }
        return '';
      };

      const rawStatus = pick('estado', 'status', 'estatus').toLowerCase();
      const status: ClientStatus =
        rawStatus === 'pendiente' || rawStatus === 'inactivo'
          ? rawStatus
          : 'activo';

      const rawFolderText = pick('carpeta', 'carpetas', 'base', 'bases', 'folder', 'grupo');
      const parsedFolders = rawFolderText
        ? rawFolderText
            .split(/[,;]/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

      return {
        fullName: pick('nombre', 'nombre completo', 'cliente', 'full name', 'name'),
        email: pick('correo', 'correo electronico', 'email', 'e-mail', 'mail'),
        company: pick('empresa', 'compania', 'organizacion', 'company'),
        phone: pick('telefono', 'celular', 'tel', 'phone', 'movil'),
        role: pick('cargo', 'puesto', 'rol', 'role', 'posicion'),
        department: pick('departamento', 'area', 'depto', 'department'),
        city: pick('ciudad', 'localidad', 'municipio', 'city'),
        country: pick('pais', 'country'),
        address: pick('direccion', 'domicilio', 'address'),
        documentId: pick('documento', 'identificacion', 'dni', 'rfc', 'curp', 'folio', 'documentid'),
        customField1: pick('datoextra1', 'dato extra 1', 'extra1', 'extra 1', 'campo 1', 'campo1'),
        customField2: pick('datoextra2', 'dato extra 2', 'extra2', 'extra 2', 'campo 2', 'campo2'),
        customField3: pick('datoextra3', 'dato extra 3', 'extra3', 'extra 3', 'campo 3', 'campo3'),
        folderIds: parsedFolders,
        status,
        notes: pick('notas', 'observaciones', 'comentarios', 'notes'),
      };
    })
    .filter((row) => Boolean(row.fullName || row.email));
}
