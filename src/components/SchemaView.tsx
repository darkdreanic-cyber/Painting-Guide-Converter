import { useRef, useState } from 'react';
import {
  Check,
  CloudDownload,
  CloudUpload,
  Copy,
  Download,
  Upload,
} from 'lucide-react';
import type { PaintingGuideDatabase } from '../types/paintingGuide';
import {
  DATABASE_SCHEMA_VERSION,
  DRIVE_DATABASE_FILENAME,
  generateSqlSchemaDdl,
  getDatabaseSchemaSpec,
} from '../utils/guideDb';

interface SchemaViewProps {
  db: PaintingGuideDatabase;
  canSyncDrive: boolean;
  isSyncingDrive: boolean;
  onSyncFromDrive: () => void;
  onRequestSaveToDrive: () => void;
  onImportDatabaseJson: (file: File) => void;
}

export function SchemaView({
  db,
  canSyncDrive,
  isSyncingDrive,
  onSyncFromDrive,
  onRequestSaveToDrive,
  onImportDatabaseJson,
}: SchemaViewProps) {
  const [schemaFormat, setSchemaFormat] = useState<'tables' | 'sql' | 'json'>(
    'tables'
  );
  const [copied, setCopied] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const entities = getDatabaseSchemaSpec();
  const sqlDdl = generateSqlSchemaDdl();
  const jsonSchemaPreview = JSON.stringify(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      title: 'PaintingGuideDatabase',
      version: DATABASE_SCHEMA_VERSION,
      storageFile: DRIVE_DATABASE_FILENAME,
      entities: entities.map((e) => ({
        tableName: e.tableName,
        primaryKey: e.primaryKey,
        foreignKey: e.foreignKey,
        fields: e.fields,
      })),
    },
    null,
    2
  );

  const handleCopyCode = async () => {
    const content = schemaFormat === 'sql' ? sqlDdl : jsonSchemaPreview;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure in restricted contexts
    }
  };

  const handleDownloadBackup = () => {
    const json = JSON.stringify({ ...db, cloudSync: undefined }, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = DRIVE_DATABASE_FILENAME;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalPaints = db.guides.reduce((sum, g) => sum + g.paints.length, 0);
  const totalSteps = db.guides.reduce((sum, g) => sum + g.steps.length, 0);
  const totalImages = db.guides.reduce(
    (sum, g) => sum + (g.finishedImages?.length || 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* Storage & Google Drive Sync Card */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Database Storage & Google Drive Sync
            </h2>
            <p className="mt-1 text-sm text-slate-600 max-w-2xl leading-relaxed">
              Your structured painting guide database is stored locally in your
              browser for instant search across models, factions, and paint
              colours, and can be synced directly to{' '}
              <span className="font-mono text-xs text-slate-800">
                {DRIVE_DATABASE_FILENAME}
              </span>{' '}
              in Google Drive.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canSyncDrive && (
              <>
                <button
                  type="button"
                  onClick={onSyncFromDrive}
                  disabled={isSyncingDrive}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap disabled:opacity-50"
                >
                  <CloudDownload className="w-3.5 h-3.5" />
                  Load from Drive
                </button>
                <button
                  type="button"
                  onClick={onRequestSaveToDrive}
                  disabled={isSyncingDrive}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap disabled:opacity-50"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  Save Library to Drive
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {onImportDatabaseJson(file);}
                e.target.value = '';
              }}
              className="hidden"
              aria-label="Import painting guides JSON backup"
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Import JSON
            </button>
          </div>
        </div>

        <dl className="pt-4 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-5 gap-5 text-sm">
          <div>
            <dt className="text-xs text-slate-500">Schema Version</dt>
            <dd className="mt-1 font-mono font-semibold text-slate-900">
              {db.schemaVersion}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Guide Records</dt>
            <dd className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
              {db.guides.length}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Indexed Paints</dt>
            <dd className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
              {totalPaints}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Instructor Steps</dt>
            <dd className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
              {totalSteps}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Finished Photos</dt>
            <dd className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
              {totalImages}
            </dd>
          </div>
        </dl>
      </section>

      {/* Schema Format Selector */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Relational & Document Schema Reference
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Indexed on model name, game system, faction, subfaction, paint
              name, paint brand, colour family, and instructor.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center p-1 bg-slate-200/80 rounded-md gap-0.5">
              <button
                type="button"
                aria-pressed={schemaFormat === 'tables'}
                onClick={() => setSchemaFormat('tables')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  schemaFormat === 'tables'
                    ? 'bg-white text-slate-900 font-semibold shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Entity Tables
              </button>
              <button
                type="button"
                aria-pressed={schemaFormat === 'sql'}
                onClick={() => setSchemaFormat('sql')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  schemaFormat === 'sql'
                    ? 'bg-white text-slate-900 font-semibold shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                SQL DDL
              </button>
              <button
                type="button"
                aria-pressed={schemaFormat === 'json'}
                onClick={() => setSchemaFormat('json')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  schemaFormat === 'json'
                    ? 'bg-white text-slate-900 font-semibold shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                JSON Schema
              </button>
            </div>

            {schemaFormat !== 'tables' && (
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {schemaFormat === 'tables' ? (
          <div className="space-y-5">
            {entities.map((entity) => (
              <div
                key={entity.tableName}
                className="bg-white border border-slate-200 rounded-lg overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      {entity.displayName}{' '}
                      <span className="font-mono text-xs font-normal text-slate-500 ml-1">
                        {entity.tableName}
                      </span>
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {entity.description}
                    </p>
                  </div>
                  <div className="text-xs font-mono text-slate-500">
                    PK: {entity.primaryKey}
                    {entity.foreignKey ? ` · FK: ${entity.foreignKey}` : ''}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                        <th className="py-2 pl-5 pr-3">Field</th>
                        <th className="py-2 px-3">Type</th>
                        <th className="py-2 px-3">Constraints</th>
                        <th className="py-2 pl-3 pr-5">Purpose</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {entity.fields.map((field) => (
                        <tr key={field.name} className="hover:bg-slate-50/60">
                          <td className="py-2.5 pl-5 pr-3 font-mono font-medium text-slate-900">
                            {field.name}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-600">
                            {field.type}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
                            {[
                              field.required ? 'Required' : 'Optional',
                              field.indexed ? 'Indexed' : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </td>
                          <td className="py-2.5 pl-3 pr-5 text-slate-600">
                            {field.description}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-slate-900 text-slate-100 rounded-lg border border-slate-800 p-5 overflow-x-auto">
            <pre className="text-xs font-mono leading-relaxed">
              <code>
                {schemaFormat === 'sql' ? sqlDdl : jsonSchemaPreview}
              </code>
            </pre>
          </div>
        )}
      </section>
    </div>
  );
}
