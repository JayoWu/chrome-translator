import Box from "@mui/material/Box";
import ReactMarkdown from "react-markdown";
import { useI18n } from "../../hooks/I18n";
import Button from "@mui/material/Button";
import Logo from "../../components/Logo";
import { SettingsAdvanced } from "./SettingsCard";
import {
  URL_PROJECT,
  URL_PROJECT_ISSUES,
  URL_PROJECT_MAINTAINER,
} from "../../config/url";

/**
 * Render the localized project details in Markdown.
 */
function AboutDetails() {
  const i18n = useI18n();
  return <ReactMarkdown>{i18n("about_md_local")}</ReactMarkdown>;
}

export default function About() {
  const i18n = useI18n();

  return (
    <Box className="kt-about-page">
      <section className="kt-about-hero">
        <Logo size={72} className="kt-about-hero__logo" />
        <h2>{i18n("app_name")}</h2>
        <div className="kt-about-hero__version">
          v{process.env.REACT_APP_VERSION}
        </div>
        <p>{i18n("settings_about_description")}</p>
        <p>
          <a href={URL_PROJECT_MAINTAINER} target="_blank" rel="noreferrer">
            FeiNiao (@1523369326)
          </a>
          {" · Windows / macOS"}
        </p>
        <small>{i18n("settings_about_license")}</small>
        <div className="kt-about-hero__actions">
          <Button
            component="a"
            variant="contained"
            href={`${URL_PROJECT}/releases`}
            target="_blank"
            rel="noreferrer"
          >
            {i18n("settings_check_updates")}
          </Button>
          <Button
            component="a"
            variant="outlined"
            href={URL_PROJECT}
            target="_blank"
            rel="noreferrer"
          >
            GitHub
          </Button>
          <Button
            component="a"
            variant="outlined"
            href={URL_PROJECT_ISSUES}
            target="_blank"
            rel="noreferrer"
          >
            {i18n("project_feedback")}
          </Button>
        </div>
      </section>

      <SettingsAdvanced
        className="kt-about-details"
        label={i18n("settings_project_details")}
      >
        <div className="kt-about-markdown">
          <AboutDetails />
        </div>
      </SettingsAdvanced>
    </Box>
  );
}
