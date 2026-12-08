import React from 'react';
import { Layout } from './components/Layout';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { FinancePage } from './pages/FinancePage';
import { InventoryPage } from './pages/InventoryPage';
import { MasterDataPage } from './pages/MasterDataPage';
import { PurchasePage } from './pages/PurchasePage';
import { RetailPage } from './pages/RetailPage';
import { WholesalePage } from './pages/WholesalePage';
import { AppProvider, useApp } from './store/AppContext';

const MainShell: React.FC = () => {
  const { activeTab } = useApp();

  return (
    <Layout>
      {activeTab === 'purchase' && <PurchasePage />}
      {activeTab === 'wholesale' && <WholesalePage />}
      {activeTab === 'retail' && <RetailPage />}
      {activeTab === 'inventory' && <InventoryPage />}
      {activeTab === 'finance' && <FinancePage />}
      {activeTab === 'master' && <MasterDataPage />}
      {activeTab === 'analytics' && <AnalyticsPage />}
    </Layout>
  );
};

export function App() {
  return (
    <AppProvider>
      <MainShell />
    </AppProvider>
  );
}

export default App;
