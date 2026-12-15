import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import DragIndicatorRoundedIcon from "@mui/icons-material/DragIndicatorRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import BugReportRoundedIcon from "@mui/icons-material/BugReportRounded";
import FeedbackRoundedIcon from "@mui/icons-material/FeedbackRounded";
import GitHubIcon from "@mui/icons-material/GitHub";
import SettingsRoundedIcon from "@mui/icons-material/SettingsRounded";
import IconButton from "@mui/material/IconButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import { useState } from "react";
import Logo from "../../components/Logo";
import { useI18n } from "../../hooks/I18n";
import { FEEDBACK_URL, PROJECT_URL } from "./supportLinks";
import PopupMenu from "./PopupMenu";

export default function Header({
  onClose,
  openSeparateWindow,
  openSettings,
  children,
}) {
  const i18n = useI18n();
  const appName = process.env.REACT_APP_NAME || "Chrome Translator";
  const [feedbackAnchor, setFeedbackAnchor] = useState(null);

  const handleHomepage = () => {
    window.open(PROJECT_URL, "_blank", "noopener,noreferrer");
  };

  const openProjectLink = (url) => {
    setFeedbackAnchor(null);
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <header
      className={`kt-popup-header${onClose ? " kt-popup-header--content" : ""}`}
    >
      {onClose && (
        <span className="kt-popup-header__drag" aria-hidden="true">
          <DragIndicatorRoundedIcon fontSize="small" />
        </span>
      )}
      <button
        type="button"
        className="kt-popup-brand-button"
        onClick={handleHomepage}
        aria-label={appName}
        title={`${appName} v${process.env.REACT_APP_VERSION}`}
      >
        <Logo size={26} className="kt-popup-header__logo" />
      </button>
      {onClose && (
        <span className="kt-popup-header__identity">
          <span className="kt-popup-header__title">{appName}</span>
          <span className="kt-popup-header__version">
            v{process.env.REACT_APP_VERSION}
          </span>
        </span>
      )}
      {children}
      {onClose && <span className="kt-popup-header__spacer" />}
      {onClose ? (
        <IconButton onClick={onClose} aria-label={i18n("close")}>
          <CloseRoundedIcon />
        </IconButton>
      ) : (
        <>
          <span className="kt-popup-header__actions">
            <IconButton
              className="kt-popup-header__feedback"
              title={i18n("popup_feedback")}
              aria-label={i18n("popup_feedback")}
              aria-controls={
                feedbackAnchor ? "kt-popup-feedback-menu" : undefined
              }
              aria-expanded={feedbackAnchor ? "true" : undefined}
              aria-haspopup="menu"
              onClick={(event) => setFeedbackAnchor(event.currentTarget)}
            >
              <FeedbackRoundedIcon />
            </IconButton>
            <IconButton
              onClick={openSeparateWindow}
              aria-label={i18n("open_separate_window")}
              title={i18n("open_separate_window")}
            >
              <OpenInNewRoundedIcon />
            </IconButton>
            <IconButton
              onClick={openSettings}
              aria-label={i18n("setting")}
              title={i18n("setting")}
            >
              <SettingsRoundedIcon />
            </IconButton>
          </span>
          <PopupMenu
            id="kt-popup-feedback-menu"
            anchorEl={feedbackAnchor}
            open={Boolean(feedbackAnchor)}
            onClose={() => setFeedbackAnchor(null)}
            ariaLabel={i18n("popup_feedback")}
            align="right"
            estimatedHeight={96}
          >
            <MenuItem onClick={() => openProjectLink(FEEDBACK_URL)}>
              <ListItemIcon>
                <BugReportRoundedIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText>{i18n("project_feedback")}</ListItemText>
            </MenuItem>
            <MenuItem onClick={() => openProjectLink(PROJECT_URL)}>
              <ListItemIcon>
                <GitHubIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText>{i18n("project_repository")}</ListItemText>
            </MenuItem>
          </PopupMenu>
        </>
      )}
    </header>
  );
}
