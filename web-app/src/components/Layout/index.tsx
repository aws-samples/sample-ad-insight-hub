import { Outlet } from 'react-router-dom';
import AppLayout from "@cloudscape-design/components/app-layout";
import Header from "@cloudscape-design/components/header";
import NavSide from '../NavSide';

const drawerWidth = 280; // Cloudscape default

function Layout() {
  return (
    <AppLayout
      navigation={<NavSide />}
      navigationWidth={drawerWidth}
      headerSelector="#header"
      content={
        <>
          <div id="header">
            <Header
              variant="h1"
              description="Demonstrations of the automated driving system development pipeline."
            >
              AD Insight Hub
            </Header>
          </div>
          <Outlet />
        </>
      }
      toolsHide
    />
  );
}

export default Layout;
