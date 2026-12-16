// AMO's Android validator requires 142 for data_collection_permissions.
// Keep desktop and Android at or above this floor, including explicit overrides.
export function checkFirefox(manifest) {
  const settings = manifest.browser_specific_settings;
  const desktop = settings?.gecko?.strict_min_version;
  const android = settings?.gecko_android;
  for (const [target, value] of [
    ['Firefox', desktop],
    ['Firefox for Android', android === undefined ? desktop : android?.strict_min_version]
  ]) {
    if (typeof value !== 'string' || !/^[1-9]\d*(?:\.\d+)*$/.test(value) || Number(value.split('.')[0]) < 142) {
      throw new Error(target + ' requires strict_min_version >= 142.0 for data_collection_permissions. Check manifests/firefox.json.');
    }
  }
}
