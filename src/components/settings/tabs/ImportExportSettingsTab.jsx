import React from 'react';
import { useTranslation } from '../../../i18n/hooks/useTranslation';
import ImportWizardDialog from '../../ImportWizardDialog';
import { buildVaultFolderOptions } from '../../../utils/importIntoVaultTree';
import { SettingsPage, SettingsSection } from '../../ui/SettingsPage';

export const ImportExportSettingsTab = ({
  wizardInitialSource,
  setWizardInitialSource,
  wizardInitialStep,
  setWizardInitialStep,
  handleImportComplete,
  toast,
  nodes = []
}) => {
  const { t } = useTranslation('settings');

  return (
    <SettingsPage
      title={t('sidebar.importExport')}
      description={t('importExportPage.description')}
      showSavedIndicator={false}
    >
      <SettingsSection
        title={t('importExportPage.wizardTitle')}
        description={t('importExportPage.wizardDescription')}
        padded
      >
        <ImportWizardDialog
          isEmbedded={true}
          visible={true}
          initialSource={wizardInitialSource}
          initialStep={wizardInitialStep}
          onHide={() => {
            if (setWizardInitialSource) setWizardInitialSource(null);
            if (setWizardInitialStep) setWizardInitialStep(0);
          }}
          onImportComplete={async (result) => {
            if (handleImportComplete) {
              return await handleImportComplete(result);
            }
          }}
          onImportPasswordsComplete={(payload) => {
            window.dispatchEvent(new CustomEvent('import-passwords-to-manager', { detail: payload }));
          }}
          showToast={(msg) => {
            if (toast?.current?.show) {
              toast.current.show(msg);
            }
          }}
          targetFolderOptions={buildVaultFolderOptions(nodes)}
          defaultTargetFolderKey="ROOT"
        />
      </SettingsSection>
    </SettingsPage>
  );
};

export default ImportExportSettingsTab;
