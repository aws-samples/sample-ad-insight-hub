import { useNavigate, useLocation } from 'react-router-dom';
import SideNavigation from "@cloudscape-design/components/side-navigation";
import Box from "@cloudscape-design/components/box";
import { useApp } from '../context/AppContext';

function NavSide() {
  const navigate = useNavigate();
  const location = useLocation();
  const { logout } = useApp();

  const handleFollow = async (event: { preventDefault: () => void; detail: { href: string } }) => {
    event.preventDefault();
    const path = event.detail.href;
    
    if (path === '/logout') {
      try {
        await logout();
        navigate('/login');
      } catch (error) {
        console.error('Error during logout:', error);
        // Navigate to login page even if there's an error
        navigate('/login');
      }
    } else {
      navigate(path);
    }
  };

  return (
    <Box padding="s">
      <Box textAlign="center" padding="s">
        <img
          src="/aws-logo.jpg"
          alt="AWS Logo"
          style={{ height: '40px', width: 'auto' }}
        />
      </Box>
      <SideNavigation
        activeHref={location.pathname}
        header={{ text: "AD Insight Hub", href: "/" }}
        onFollow={handleFollow}
        items={[
          {
            type: "section",
            text: "Video Labeling",
            items: [
              { type: "link", text: "Datasets", href: "/datasets" },
              { type: "link", text: "Models", href: "/models" },
              { type: "link", text: "Labeling Tasks", href: "/tasks" },
              { type: "link", text: "Labeling Results", href: "/labeling-results" }
            ]
          },
          {
            type: "section",
            text: "Bounding Box Annotation",
            items: [
              { type: "link", text: "Nova Demo", href: "/nova-demo" },
              { type: "link", text: "Nova Pro", href: "/bb1" },
              { type: "link", text: "Nova Lite", href: "/bb2" },
            ]
          },
          {
            type: "section",
            text: "Multimodal Image Retrieval",
            items: [
              { type: "link", text: "CLIP-based", href: "/image1" },
              { type: "link", text: "DINOv2-based", href: "/image2" },
            ]
          },
          {
            type: "section",
            text: "Cosmos",
            items: [
              { type: "link", text: "Scene Generation", href: "/cosmos" }
            ]
          },
          {
            type: "section",
            text: "Account",
            items: [
              { type: "link", text: "Logout", href: "/logout" }
            ]
          }
        ]}
      />
    </Box>
  );
}

export default NavSide;
