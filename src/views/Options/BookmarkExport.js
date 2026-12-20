import { useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import LoadingButton from "@mui/lab/LoadingButton";
import { browser } from "../../libs/browser";
import { useI18n } from "../../hooks/I18n";
import { useAlert } from "../../hooks/Alert";
import { exportOverviewBackup } from "../../libs/overviewBackup";
import {
  BOOKMARK_PERMISSION,
  BookmarkTooLargeError,
  encodeConfigBookmark,
  listConfigBookmarks,
  writeConfigBookmark,
} from "../../libs/bookmarkConfig";

export default function BookmarkExport({ onClose }) {
  const i18n = useI18n();
  const alert = useAlert();
  // null 表示未读取书签。复制链接不需要书签权限。
  const [bookmarks, setBookmarks] = useState(null);
  const [destination, setDestination] = useState("link");
  const [title, setTitle] = useState("KISS Translator");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [includeKeys, setIncludeKeys] = useState(false);
  const [rules, setRules] = useState(false);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const loadBookmarks = async () => {
    setBusy(true);
    setError("");
    try {
      // Firefox 需要从真实点击直接发出权限请求，中途不要 await 其他操作。
      if (!(await browser.permissions.request(BOOKMARK_PERMISSION))) return;
      setBookmarks(await listConfigBookmarks(browser));
      setDestination((previous) => (previous === "link" ? "create" : previous));
    } catch {
      setError("bookmark_operation_failed");
    } finally {
      setBusy(false);
    }
  };

  const validPassword =
    password.trim().length >= 12 &&
    password.length <= 256 &&
    password === repeat;
  const submit = async () => {
    if (busy || !validPassword) return;
    setBusy(true);
    setError("");
    try {
      const json = await exportOverviewBackup(
        rules ? ["setting", "rules"] : ["setting"],
        {
          includeKeys,
          password: "",
        }
      );
      const link = await encodeConfigBookmark(json, password);
      if (destination === "link") {
        setPassword("");
        setRepeat("");
        setUrl(link);
      } else {
        const target = bookmarks?.find((entry) => entry.id === destination);
        if (!target && destination !== "create")
          throw new Error("Missing bookmark");
        if (destination === "create" && !title.trim())
          throw new Error("Missing title");
        await writeConfigBookmark(browser, {
          target,
          title: title.trim(),
          url: link,
        });
        alert.success(i18n("bookmark_saved"));
        onClose();
      }
    } catch (e) {
      setError(
        e instanceof BookmarkTooLargeError
          ? "bookmark_too_large"
          : "bookmark_operation_failed"
      );
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      alert.success(i18n("bookmark_link_copied"));
    } catch {
      setError("bookmark_copy_failed");
    }
  };

  return (
    <Dialog open fullWidth maxWidth="sm" onClose={busy ? undefined : onClose}>
      <DialogTitle>{i18n("bookmark_export")}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Alert severity="info">{i18n("bookmark_hint")}</Alert>
          {url ? (
            <TextField
              label={i18n("bookmark_link")}
              value={url}
              inputProps={{ readOnly: true }}
              onFocus={(event) => event.target.select()}
            />
          ) : (
            <>
              <Stack>
                <FormControlLabel
                  label={i18n("backup_include_keys")}
                  control={
                    <Checkbox
                      disabled={busy}
                      checked={includeKeys}
                      onChange={(_, value) => setIncludeKeys(value)}
                    />
                  }
                />
                <FormControlLabel
                  label={i18n("bookmark_include_rules")}
                  control={
                    <Checkbox
                      disabled={busy}
                      checked={rules}
                      onChange={(_, value) => setRules(value)}
                    />
                  }
                />
              </Stack>
              {bookmarks === null ? (
                <Button disabled={busy} onClick={loadBookmarks}>
                  {i18n("bookmark_enable")}
                </Button>
              ) : (
                <TextField
                  select
                  disabled={busy}
                  value={destination}
                  onChange={(event) => setDestination(event.target.value)}
                  label={i18n("bookmark_destination")}
                >
                  <MenuItem value="link">{i18n("bookmark_link")}</MenuItem>
                  <MenuItem value="create">{i18n("bookmark_create")}</MenuItem>
                  {bookmarks.map((entry) => (
                    <MenuItem key={entry.id} value={entry.id}>
                      {i18n("bookmark_update")}:{" "}
                      {entry.title || "KISS Translator"} (#{entry.id})
                    </MenuItem>
                  ))}
                </TextField>
              )}
              {destination === "create" && (
                <TextField
                  disabled={busy}
                  label={i18n("bookmark_title")}
                  value={title}
                  inputProps={{ maxLength: 100 }}
                  onChange={(event) => setTitle(event.target.value)}
                />
              )}
              <TextField
                disabled={busy}
                type="password"
                autoComplete="new-password"
                label={i18n("backup_password")}
                helperText={i18n("bookmark_password_hint")}
                value={password}
                inputProps={{ maxLength: 256 }}
                onChange={(event) => setPassword(event.target.value)}
              />
              <TextField
                disabled={busy}
                type="password"
                autoComplete="new-password"
                label={i18n("confirm_sync_encrypt_key")}
                value={repeat}
                inputProps={{ maxLength: 256 }}
                onChange={(event) => setRepeat(event.target.value)}
              />
            </>
          )}
          {!!error && <Alert severity="error">{i18n(error)}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={onClose}>
          {i18n("cancel")}
        </Button>
        {url ? (
          <Button variant="contained" onClick={copy}>
            {i18n("bookmark_copy")}
          </Button>
        ) : (
          <LoadingButton
            variant="contained"
            loading={busy}
            disabled={
              !validPassword || (destination === "create" && !title.trim())
            }
            onClick={submit}
          >
            {i18n(
              destination === "link"
                ? "bookmark_generate"
                : destination === "create"
                  ? "bookmark_create"
                  : "bookmark_update"
            )}
          </LoadingButton>
        )}
      </DialogActions>
    </Dialog>
  );
}
