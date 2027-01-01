/* ===== Vault frontend ===== */
const $ = (s) => document.querySelector(s);
const api = () => (window.pywebview && window.pywebview.api) || null;

// Мост pywebview внедряется асинхронно уже ПОСЛЕ загрузки страницы (событие
// 'pywebviewready'). Нужно дождаться его перед решением «бэкенда нет → демо»,
// иначе собранное приложение ошибочно уходит в демо-режим (показывает демо-
// устройство, демо-копии и запасную версию). В браузере (скриншоты) события
// нет — по истечении timeout честно возвращаем false, и включается демо.
function whenApiReady(timeout = 5000) {
  return new Promise((resolve) => {
    if (window.pywebview && window.pywebview.api) return resolve(true);
    let done = false;
    const finish = (ok) => { if (!done) { done = true; resolve(ok); } };
    window.addEventListener('pywebviewready', () => finish(true), { once: true });
    const t0 = Date.now();
    (function poll() {
      if (window.pywebview && window.pywebview.api) return finish(true);
      if (Date.now() - t0 >= timeout) return finish(false);
      setTimeout(poll, 60);
    })();
  });
}

const ICON = {
  calendar: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none"><rect x="4" y="5.5" width="16" height="15" rx="3" stroke="currentColor" stroke-width="1.8"/><path d="M4 9.5h16M8 3.5v3M16 3.5v3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  photos: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none"><rect x="3.5" y="5" width="17" height="14" rx="3" stroke="currentColor" stroke-width="1.8"/><circle cx="8.5" cy="10" r="1.6" fill="currentColor"/><path d="M5 17l4.5-4 3 2.5L16 12l3 3.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  contacts: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="9" r="3.4" stroke="currentColor" stroke-width="1.8"/><path d="M5.5 19a6.5 6.5 0 0 1 13 0" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  notes: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none"><rect x="5" y="3.5" width="14" height="17" rx="3" stroke="currentColor" stroke-width="1.8"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  events: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none"><rect x="4" y="5.5" width="16" height="15" rx="3" stroke="currentColor" stroke-width="1.8"/><path d="M4 9.5h16M8 3.5v3M16 3.5v3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="15" r="1.6" fill="currentColor"/></svg>',
  messages: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none"><path d="M5 5.5h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9l-4 3.5V7.5a2 2 0 0 1 2-2z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  mic: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none"><rect x="9" y="3" width="6" height="11" rx="3" stroke="currentColor" stroke-width="1.8"/><path d="M6 11a6 6 0 0 0 12 0M12 17v3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  files: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h3l2 2H18a2 2 0 0 1 2 2v7.5A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5v-9z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  doc: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M7 3.5h7l4 4v13H7z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M14 3.5v4h4" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
  key: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none"><circle cx="8" cy="15" r="4" stroke="currentColor" stroke-width="1.8"/><path d="M10.8 12.2 20 3m-3 0 2.5 2.5M14.5 5.5 17 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  apps: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none"><rect x="4" y="4" width="6.5" height="6.5" rx="2" stroke="currentColor" stroke-width="1.8"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2" stroke="currentColor" stroke-width="1.8"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2" stroke="currentColor" stroke-width="1.8"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2" stroke="currentColor" stroke-width="1.8"/></svg>',
  video: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none"><rect x="3" y="6" width="12" height="12" rx="2.6" stroke="currentColor" stroke-width="1.8"/><path d="M15 10.5 20.5 7v10L15 13.5" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  android: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none"><path d="M5 11.5a1 1 0 0 1 1 1V17a1.4 1.4 0 0 0 1.4 1.4h9.2A1.4 1.4 0 0 0 18 17v-4.5a1 1 0 0 1 2 0V17a1 1 0 0 1-1 1v2a1.3 1.3 0 0 1-2.6 0v-1.4H9.6V20a1.3 1.3 0 0 1-2.6 0v-2a1 1 0 0 1-1-1v-4.5a1 1 0 0 1-1-1Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M7 11.5a5 5 0 0 1 10 0Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M8.5 6 7.3 4.3M15.5 6l1.2-1.7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="9.6" cy="9" r=".7" fill="currentColor"/><circle cx="14.4" cy="9" r=".7" fill="currentColor"/></svg>',
};

const CATS = [
  { key: 'photos', title: 'Фото и видео', icon: 'photos', cls: '' },
  { key: 'messages', title: 'Сообщения', icon: 'messages', cls: 'green' },
  { key: 'contacts', title: 'Контакты', icon: 'contacts', cls: 'green' },
  { key: 'notes', title: 'Заметки', icon: 'notes', cls: 'orange' },
  { key: 'voicememos', title: 'Голосовые заметки', icon: 'mic', cls: 'violet' },
  { key: 'calendar', title: 'События календаря', icon: 'events', cls: 'violet' },
  { key: 'files', title: 'Все файлы', icon: 'files', cls: '' },
  { key: 'passwords', title: 'Пароли', icon: 'key', cls: 'orange' },
  { key: 'appdata', title: 'Данные приложений', icon: 'apps', cls: 'green' },
];

const PIN = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="10" r="2.4" fill="currentColor"/></svg>';

/* ===== i18n: ru / en / uk ===== */
const MONTHS = {
  ru: { full: ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'],
    short: ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'] },
  en: { full: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    short: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] },
  uk: { full: ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'],
    short: ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'] },
};
const UNITS = { ru: ['Б', 'КБ', 'МБ', 'ГБ'], en: ['B', 'KB', 'MB', 'GB'], uk: ['Б', 'КБ', 'МБ', 'ГБ'] };

const I18N = {
  ru: {
    brand_sub: 'Резервные копии iPhone', status_on: 'Подключено', status_off: 'Не найдено',
    upd_title: 'Доступно обновление', upd_get: 'Обновить', upd_later: 'Позже', upd_new: 'Версия {v}',
    about: 'О программе', about_ver: 'Vault {v}', check_upd: 'Проверить обновления',
    upd_checking: 'Проверяю…', upd_none: 'У вас последняя версия',
    upd_downloading: 'Скачивание… {p}%', upd_downloaded: 'Скачано — папка открыта',
    upd_dl_fail: 'Не удалось скачать обновление',
    storage_right: 'последняя копия сегодня', last_backup: 'Последняя копия: {date}', last_backup_none: 'Копий ещё нет', storage_used: 'Занято {u} из {t}',
    store_used: 'Занято', store_free: 'Свободно',
    sample_device: 'iPhone Марии', btn_backup: 'Создать резервную копию',
    cap_full: 'Полная копия iPhone на этот компьютер', restore: 'Восстановить',
    view_copy: 'Просмотреть копию', view_short: 'Просмотр', cancel: 'Отменить', settings: 'Настройки',
    dest_folder: 'Папка для копий', change: 'Изменить', encrypt: 'Шифровать копию',
    encrypt_sub: 'пароли, Health, история Safari', pw_ph: 'Пароль шифрования',
    pw_confirm_ph: 'Повторите пароль',
    pw_warn: 'Потеряете этот пароль — восстановить копию будет невозможно.',
    pw_required: 'Введите пароль шифрования', pw_mismatch: 'Пароли не совпадают',
    nt_title: 'Нужны утилиты libimobiledevice',
    nt_sub: 'Vault использует их для связи с iPhone по USB. Установите их один раз для вашей системы:',
    nt_retry: 'Проверить снова', nt_help: 'Открыть инструкцию', nt_missing: 'Не найдено:',
    space_warn: 'На диске может не хватить места: копия до {need}, свободно {free}. Продолжить всё равно?',
    saved_copies: 'Сохранённые копии', browse_title: 'Содержимое копии',
    delete: 'Удалить', deleted: 'Копия удалена', delete_fail: 'Не удалось удалить копию',
    delete_confirm: 'Удалить копию от {date}? Это действие необратимо.',
    no_backups_t: 'Пока нет копий', no_backups_s: 'Создайте первую резервную копию кнопкой выше.',
    search_ph: 'Поиск в этой категории…', select_all: 'Выбрать все', nothing_sel: 'Ничего не выбрано',
    extract_sel: 'Извлечь выбранное', back: 'Назад', theme: 'Тема', lang_group: 'Язык', prog_label: 'Прогресс копирования', browse_nav: 'Категории', select_item: 'Выбрать', open_item: 'Открыть', a_photo: 'Фото', a_video: 'Видео',
    prog_copy: 'Копирование…', prog_restore: 'Восстановление…', prog_done: 'Готово', prog_failed: 'Не удалось', prog_cancelled: 'Отменено', speed: 'Скорость', last: 'последняя',
    left_label: 'Осталось', eta_calc: 'оцениваю время…', u_sec: 'с', u_min: 'мин', u_hr: 'ч',
    reconnect_lost: 'Связь потеряна — жду переподключения…', reconnect_go: 'Продолжаю с места обрыва…',
    objects: 'объектов', of: 'из', selected: 'Выбрано', empty_found: 'Ничего не найдено',
    empty_here: 'В этой копии пусто', extracted: 'Извлечено: {n} → {dest}',
    extract_fail: 'Не удалось извлечь', extracted_demo: 'Извлечено объектов: {n} (демо)',
    extracted_demo1: 'Извлечено (демо)', err: 'Ошибка', all: 'Все', place: 'Место',
    all_places: 'Все места', close: 'Закрыть', pv_file: 'Извлечь файл', pv_txt: 'Извлечь .txt',
    pv_vcf: 'Извлечь .vcf', pv_csv: 'Извлечь в .csv', pv_m4a: 'Извлечь .m4a', pv_conv: 'Извлечь переписку',
    no_date: 'Без даты',
    note_label: 'Заметка', phone: 'телефон', email: 'e‑mail', place_field: 'место', path_field: 'путь',
    msg_count: '{n} сообщений', msg_last: 'последнее', video_word: 'видео', all_day: 'весь день',
    device_not_found: 'iPhone не найден', connect_cable: 'Подключите устройство кабелем',
    connect_title: 'Подключите iPhone', connect_s1: 'Подключите iPhone кабелем к компьютеру',
    connect_s2: 'Разблокируйте и нажмите «Доверять»', connect_wait: 'Ищу устройство…',
    restore_confirm: 'Восстановление заменит все данные на iPhone содержимым копии от {date}. Устройство перезагрузится.',
    restore_title: 'Восстановление из копии', restore_type: 'Для подтверждения введите имя устройства:', restore_do: 'Восстановить',
    restore_pw: 'Введите пароль шифрования резервной копии:',
    log_found: 'Найдено устройство: iPhone Марии', log_ready: 'Готово к работе. Нажмите «Создать резервную копию».',
    cat_photos: 'Фото и видео', cat_messages: 'Сообщения', cat_contacts: 'Контакты', cat_notes: 'Заметки',
    cat_voicememos: 'Голосовые заметки', cat_calendar: 'События календаря', cat_files: 'Все файлы',
    cat_passwords: 'Пароли', cat_appdata: 'Данные приложений',
    fmt_photos: 'фото и видео → файлами', fmt_contacts: 'контакты → .vcf и .csv', fmt_notes: 'заметки → .txt',
    fmt_calendar: 'события → .csv', fmt_messages: 'переписка → .txt', fmt_voicememos: 'аудио → .m4a',
    fmt_files: 'любые файлы → как есть', fmt_passwords: 'связка ключей → .csv', fmt_appdata: 'файлы приложения → как есть',
    pw_prompt: 'Введите пароль зашифрованной копии, чтобы показать пароли:',
    pw_unlock: 'Показать', pw_show: 'Показать', pw_hide: 'Скрыть', pw_copy: 'Скопировать',
    pw_copied: 'Скопировано', pw_copied_clear: 'Скопировано · очистится через 30 с', pw_export_warn: 'Экспорт сохранит все пароли в CSV открытым текстом, без шифрования. Любой, у кого есть доступ к файлу, сможет их прочитать. Продолжить?', pw_export: 'Экспорт в CSV', pw_sites: 'Сайты и приложения', pw_wifi: 'Wi‑Fi',
    pw_binary: 'нечитаемо', pw_only_enc: 'Пароли доступны только из зашифрованной копии.',
    pw_err_lib: 'Для чтения паролей нужен пакет iOSbackup (pip install iOSbackup).',
    pw_err_open: 'Неверный пароль или копия не зашифрована.',
    pw_err_no_keychain: 'Связка ключей в этой копии не найдена.',
    pw_err_empty: 'Паролей в связке ключей не найдено.',
    app_need_dev: 'Подключите iPhone — данные приложений читаются вживую по USB.',
    app_err_lib: 'Для доступа к приложениям нужен пакет pymobiledevice3 (pip install pymobiledevice3).',
    app_sharing: 'файловый обмен', app_extract_btn: 'Извлечь данные',
    app_scope_docs: 'Только Documents', app_scope_all: 'Весь контейнер', app_scope_group: 'Область',
    app_exporting: 'Извлечение данных приложения…', apps_empty: 'Приложения не найдены',
    app_pick_hint: 'Нажмите на приложение, чтобы просмотреть его данные',
    app_search_ph: 'Поиск приложения…', app_back_apps: 'Все приложения',
    app_up: 'Вверх', app_dir_empty: 'Папка пуста', app_loading: 'Загрузка…',
    app_extract_all: 'Извлечь всё', app_extract_sel0: 'Извлечь выбранное',
    app_extract_sel_n: 'Извлечь выбранное ({n})', app_folder: 'папка',
    app_add_files: 'Добавить файлы', app_uploading: 'Загрузка в приложение…',
    app_uploaded: 'Добавлено в приложение: {n}', app_upload_fail: 'Не удалось добавить файлы',
    ab_title: 'Перенос с Android', ab_sub: 'Фото, видео, файлы и контакты → на iPhone',
    ab_open: 'Открыть', ab_head: 'Перенос с Android на iPhone',
    imp_title: 'Импорт фото/видео на iPhone', imp_sub: 'С компьютера → в медиатеку iPhone',
    imp_open: 'Импорт', imp_progress: 'Импорт фото/видео…',
    imp_done: 'Загружено на iPhone: {n}', imp_none: 'В папке нет фото или видео',
    imp_no_iphone: 'iPhone не подключён', imp_err: 'Не удалось импортировать',
    imp_encrypted: 'Копия зашифрована — снимите шифрование',
    tr_title: 'Перенос фото/видео с другого iPhone',
    tr_sub: 'Из копии старого iPhone → на подключённый', tr_open: 'Перенести',
    tr_no_backup: 'В папке нет резервной копии iPhone',
    ab_searching: 'Ищу Android…', ab_no_dev: 'Android не найден',
    ab_connect_hint: 'Подключите Android кабелем и включите «Отладку по USB».',
    ab_unauth: 'Разрешите отладку на телефоне',
    ab_unauth_hint: 'На экране Android нажмите «Разрешить отладку по USB».',
    ab_adb_missing: 'Не найден ADB (Android Platform Tools)',
    ab_adb_hint: 'Установите Android Platform Tools (adb) и включите на телефоне «Отладку по USB».',
    ab_dev_line: 'Android · {model}{ver}', ab_pick: 'Что перенести',
    ab_cat_photos: 'Фото', ab_cat_videos: 'Видео', ab_cat_music: 'Музыка',
    ab_cat_files: 'Файлы и документы', ab_cat_contacts: 'Контакты',
    ab_to_phone: 'в «Фото» iPhone', ab_to_pc: 'на компьютер', ab_to_vcf: '.vcf на компьютер',
    ab_note: 'SMS, iMessage и переписки приложений перенести нельзя — для них используйте «Move to iOS» на новом (сброшенном) iPhone.',
    ab_start: 'Начать перенос', ab_cancel: 'Отменить', ab_nothing: 'Ничего не выбрано',
    ab_need_iphone: 'Для фото и видео подключите iPhone.',
    ab_ph_pull_media: 'Копирую фото и видео с Android…', ab_ph_push: 'Заливаю на iPhone…',
    ab_ph_pull_folder: 'Копирую файлы…', ab_ph_contacts: 'Собираю контакты…',
    ab_done: 'Перенос завершён', ab_cancelled: 'Перенос отменён',
    ab_done_phone: '{n} фото/видео → iPhone',
    ab_done_folder: '{n} файлов → папка', ab_done_contacts: '{n} контактов → contacts.vcf',
    ab_hint_photos: 'Фото появятся в «Фото» (иногда нужно переподключить iPhone).',
    ab_hint_vcf: 'Откройте contacts.vcf на iPhone (AirDrop/почта/«Файлы»), чтобы добавить контакты.',
    ab_retry: 'Повторить поиск', ab_count: '{n} шт.',
    ab_open_folder: 'Открыть папку', ab_skipped: 'Пропущено (уже на iPhone): {n}',
    ab_dest_note: 'Файлы, музыка и контакты сохранятся в папку на компьютере — её выберете при старте.',
    ab_no_space_t: 'Недостаточно места на iPhone',
    ab_no_space_d: 'Нужно ≈ {need}, свободно {free}. Освободите место и попробуйте снова.',
    ab_cs1: 'Подключите Android кабелем', ab_cs2: 'Включите «Отладку по USB» и нажмите «Разрешить»',
  },
  en: {
    brand_sub: 'iPhone backups', status_on: 'Connected', status_off: 'Not found',
    upd_title: 'Update available', upd_get: 'Update', upd_later: 'Later', upd_new: 'Version {v}',
    about: 'About', about_ver: 'Vault {v}', check_upd: 'Check for updates',
    upd_checking: 'Checking…', upd_none: 'You have the latest version',
    upd_downloading: 'Downloading… {p}%', upd_downloaded: 'Downloaded — folder opened',
    upd_dl_fail: 'Could not download the update',
    storage_right: 'last backup today', last_backup: 'Last backup: {date}', last_backup_none: 'No backups yet', storage_used: '{u} of {t} used',
    store_used: 'Used', store_free: 'Free',
    sample_device: 'Maria’s iPhone', btn_backup: 'Create backup',
    cap_full: 'Full iPhone backup to this computer', restore: 'Restore',
    view_copy: 'Browse backup', view_short: 'Browse', cancel: 'Cancel', settings: 'Settings',
    dest_folder: 'Backup folder', change: 'Change', encrypt: 'Encrypt backup',
    encrypt_sub: 'passwords, Health, Safari history', pw_ph: 'Encryption password',
    pw_confirm_ph: 'Repeat password',
    pw_warn: 'If you lose this password, the backup cannot be restored.',
    pw_required: 'Enter an encryption password', pw_mismatch: 'Passwords do not match',
    nt_title: 'libimobiledevice tools required',
    nt_sub: 'Vault uses them to talk to the iPhone over USB. Install them once for your system:',
    nt_retry: 'Check again', nt_help: 'Open instructions', nt_missing: 'Not found:',
    space_warn: 'The disk may run out of space: backup up to {need}, {free} free. Continue anyway?',
    saved_copies: 'Saved backups', browse_title: 'Backup contents',
    delete: 'Delete', deleted: 'Backup deleted', delete_fail: 'Could not delete the backup',
    delete_confirm: 'Delete the backup from {date}? This cannot be undone.',
    no_backups_t: 'No backups yet', no_backups_s: 'Create your first backup with the button above.',
    search_ph: 'Search in this category…', select_all: 'Select all', nothing_sel: 'Nothing selected',
    extract_sel: 'Extract selected', back: 'Back', theme: 'Theme', lang_group: 'Language', prog_label: 'Backup progress', browse_nav: 'Categories', select_item: 'Select', open_item: 'Open', a_photo: 'Photo', a_video: 'Video',
    prog_copy: 'Copying…', prog_restore: 'Restoring…', prog_done: 'Done', prog_failed: 'Failed', prog_cancelled: 'Cancelled', speed: 'Speed', last: 'latest',
    left_label: 'Remaining', eta_calc: 'estimating…', u_sec: 's', u_min: 'min', u_hr: 'h',
    reconnect_lost: 'Connection lost — waiting for device…', reconnect_go: 'Resuming where it stopped…',
    objects: 'items', of: 'of', selected: 'Selected', empty_found: 'Nothing found',
    empty_here: 'This backup is empty', extracted: 'Extracted: {n} → {dest}',
    extract_fail: 'Could not extract', extracted_demo: 'Extracted items: {n} (demo)',
    extracted_demo1: 'Extracted (demo)', err: 'Error', all: 'All', place: 'Place',
    all_places: 'All places', close: 'Close', pv_file: 'Extract file', pv_txt: 'Extract .txt',
    pv_vcf: 'Extract .vcf', pv_csv: 'Extract to .csv', pv_m4a: 'Extract .m4a', pv_conv: 'Extract conversation',
    no_date: 'No date',
    note_label: 'Note', phone: 'phone', email: 'e‑mail', place_field: 'place', path_field: 'path',
    msg_count: '{n} messages', msg_last: 'last', video_word: 'video', all_day: 'all day',
    device_not_found: 'iPhone not found', connect_cable: 'Connect the device with a cable',
    connect_title: 'Connect your iPhone', connect_s1: 'Plug your iPhone into the computer with a cable',
    connect_s2: 'Unlock it and tap “Trust”', connect_wait: 'Looking for a device…',
    restore_confirm: 'Restoring will replace all data on the iPhone with the backup from {date}. The device will restart.',
    restore_title: 'Restore from backup', restore_type: 'Type the device name to confirm:', restore_do: 'Restore',
    restore_pw: 'Enter the backup encryption password:',
    log_found: 'Device found: Maria’s iPhone', log_ready: 'Ready. Click “Create backup”.',
    cat_photos: 'Photos & video', cat_messages: 'Messages', cat_contacts: 'Contacts', cat_notes: 'Notes',
    cat_voicememos: 'Voice memos', cat_calendar: 'Calendar events', cat_files: 'All files',
    cat_passwords: 'Passwords', cat_appdata: 'App data',
    fmt_photos: 'photos & video → as files', fmt_contacts: 'contacts → .vcf and .csv', fmt_notes: 'notes → .txt',
    fmt_calendar: 'events → .csv', fmt_messages: 'conversation → .txt', fmt_voicememos: 'audio → .m4a',
    fmt_files: 'any files → as-is', fmt_passwords: 'keychain → .csv', fmt_appdata: 'app files → as-is',
    pw_prompt: 'Enter the encrypted backup password to reveal passwords:',
    pw_unlock: 'Reveal', pw_show: 'Show', pw_hide: 'Hide', pw_copy: 'Copy',
    pw_copied: 'Copied', pw_copied_clear: 'Copied · clears in 30 s', pw_export_warn: 'Export saves every password to a CSV in plain text, unencrypted. Anyone with access to the file can read them. Continue?', pw_export: 'Export to CSV', pw_sites: 'Sites & apps', pw_wifi: 'Wi‑Fi',
    pw_binary: 'unreadable', pw_only_enc: 'Passwords are available only from an encrypted backup.',
    pw_err_lib: 'Reading passwords needs the iOSbackup package (pip install iOSbackup).',
    pw_err_open: 'Wrong password or the backup is not encrypted.',
    pw_err_no_keychain: 'No keychain found in this backup.',
    pw_err_empty: 'No passwords found in the keychain.',
    app_need_dev: 'Connect an iPhone — app data is read live over USB.',
    app_err_lib: 'App access needs the pymobiledevice3 package (pip install pymobiledevice3).',
    app_sharing: 'file sharing', app_extract_btn: 'Extract data',
    app_scope_docs: 'Documents only', app_scope_all: 'Whole container', app_scope_group: 'Scope',
    app_exporting: 'Extracting app data…', apps_empty: 'No apps found',
    app_pick_hint: 'Tap an app to browse its data',
    app_search_ph: 'Search apps…', app_back_apps: 'All apps',
    app_up: 'Up', app_dir_empty: 'Folder is empty', app_loading: 'Loading…',
    app_extract_all: 'Extract all', app_extract_sel0: 'Extract selected',
    app_extract_sel_n: 'Extract selected ({n})', app_folder: 'folder',
    app_add_files: 'Add files', app_uploading: 'Uploading to app…',
    app_uploaded: 'Added to app: {n}', app_upload_fail: 'Could not add files',
    ab_title: 'Transfer from Android', ab_sub: 'Photos, video, files & contacts → to iPhone',
    ab_open: 'Open', ab_head: 'Android → iPhone transfer',
    imp_title: 'Import photos/videos to iPhone', imp_sub: 'From computer → to iPhone library',
    imp_open: 'Import', imp_progress: 'Importing photos/videos…',
    imp_done: 'Uploaded to iPhone: {n}', imp_none: 'No photos or videos in the folder',
    imp_no_iphone: 'iPhone not connected', imp_err: 'Import failed',
    imp_encrypted: 'Backup is encrypted — turn encryption off',
    tr_title: 'Transfer photos/videos from another iPhone',
    tr_sub: 'From an old iPhone backup → to the connected one', tr_open: 'Transfer',
    tr_no_backup: 'No iPhone backup in the folder',
    ab_searching: 'Looking for Android…', ab_no_dev: 'No Android found',
    ab_connect_hint: 'Connect an Android with a cable and enable “USB debugging”.',
    ab_unauth: 'Allow debugging on the phone',
    ab_unauth_hint: 'On the Android screen tap “Allow USB debugging”.',
    ab_adb_missing: 'ADB (Android Platform Tools) not found',
    ab_adb_hint: 'Install Android Platform Tools (adb) and enable “USB debugging” on the phone.',
    ab_dev_line: 'Android · {model}{ver}', ab_pick: 'What to transfer',
    ab_cat_photos: 'Photos', ab_cat_videos: 'Video', ab_cat_music: 'Music',
    ab_cat_files: 'Files & documents', ab_cat_contacts: 'Contacts',
    ab_to_phone: 'to iPhone Photos', ab_to_pc: 'to computer', ab_to_vcf: '.vcf to computer',
    ab_note: 'SMS, iMessage and in-app chats can’t be transferred — use “Move to iOS” on a new (reset) iPhone for those.',
    ab_start: 'Start transfer', ab_cancel: 'Cancel', ab_nothing: 'Nothing selected',
    ab_need_iphone: 'Connect an iPhone for photos and video.',
    ab_ph_pull_media: 'Copying photos & video from Android…', ab_ph_push: 'Uploading to iPhone…',
    ab_ph_pull_folder: 'Copying files…', ab_ph_contacts: 'Collecting contacts…',
    ab_done: 'Transfer complete', ab_cancelled: 'Transfer cancelled',
    ab_done_phone: '{n} photos/videos → iPhone',
    ab_done_folder: '{n} files → folder', ab_done_contacts: '{n} contacts → contacts.vcf',
    ab_hint_photos: 'Photos will appear in Photos (you may need to reconnect the iPhone).',
    ab_hint_vcf: 'Open contacts.vcf on the iPhone (AirDrop/mail/Files) to add the contacts.',
    ab_retry: 'Search again', ab_count: '{n}',
    ab_open_folder: 'Open folder', ab_skipped: 'Skipped (already on iPhone): {n}',
    ab_dest_note: 'Files, music and contacts are saved to a folder on the computer — you pick it at start.',
    ab_no_space_t: 'Not enough space on iPhone',
    ab_no_space_d: 'Needs ≈ {need}, {free} free. Free up space and try again.',
    ab_cs1: 'Connect the Android with a cable', ab_cs2: 'Enable “USB debugging” and tap “Allow”',
  },
  uk: {
    brand_sub: 'Резервні копії iPhone', status_on: 'Підключено', status_off: 'Не знайдено',
    upd_title: 'Доступне оновлення', upd_get: 'Оновити', upd_later: 'Пізніше', upd_new: 'Версія {v}',
    about: 'Про програму', about_ver: 'Vault {v}', check_upd: 'Перевірити оновлення',
    upd_checking: 'Перевіряю…', upd_none: 'У вас найновіша версія',
    upd_downloading: 'Завантаження… {p}%', upd_downloaded: 'Завантажено — теку відкрито',
    upd_dl_fail: 'Не вдалося завантажити оновлення',
    storage_right: 'остання копія сьогодні', last_backup: 'Остання копія: {date}', last_backup_none: 'Копій ще немає', storage_used: 'Зайнято {u} з {t}',
    store_used: 'Зайнято', store_free: 'Вільно',
    sample_device: 'iPhone Марії', btn_backup: 'Створити резервну копію',
    cap_full: 'Повна копія iPhone на цей комп’ютер', restore: 'Відновити',
    view_copy: 'Переглянути копію', view_short: 'Перегляд', cancel: 'Скасувати', settings: 'Налаштування',
    dest_folder: 'Тека для копій', change: 'Змінити', encrypt: 'Шифрувати копію',
    encrypt_sub: 'паролі, Health, історія Safari', pw_ph: 'Пароль шифрування',
    pw_confirm_ph: 'Повторіть пароль',
    pw_warn: 'Якщо втратите цей пароль, відновити копію буде неможливо.',
    pw_required: 'Введіть пароль шифрування', pw_mismatch: 'Паролі не збігаються',
    nt_title: 'Потрібні утиліти libimobiledevice',
    nt_sub: 'Vault використовує їх для зв’язку з iPhone через USB. Встановіть їх один раз для вашої системи:',
    nt_retry: 'Перевірити знову', nt_help: 'Відкрити інструкцію', nt_missing: 'Не знайдено:',
    space_warn: 'На диску може забракнути місця: копія до {need}, вільно {free}. Продовжити попри це?',
    saved_copies: 'Збережені копії', browse_title: 'Вміст копії',
    delete: 'Видалити', deleted: 'Копію видалено', delete_fail: 'Не вдалося видалити копію',
    delete_confirm: 'Видалити копію від {date}? Цю дію не можна скасувати.',
    no_backups_t: 'Поки немає копій', no_backups_s: 'Створіть першу резервну копію кнопкою вище.',
    search_ph: 'Пошук у цій категорії…', select_all: 'Вибрати всі', nothing_sel: 'Нічого не вибрано',
    extract_sel: 'Видобути вибране', back: 'Назад', theme: 'Тема', lang_group: 'Мова', prog_label: 'Прогрес копіювання', browse_nav: 'Категорії', select_item: 'Вибрати', open_item: 'Відкрити', a_photo: 'Фото', a_video: 'Відео',
    prog_copy: 'Копіювання…', prog_restore: 'Відновлення…', prog_done: 'Готово', prog_failed: 'Не вдалося', prog_cancelled: 'Скасовано', speed: 'Швидкість', last: 'остання',
    left_label: 'Залишилось', eta_calc: 'оцінюю час…', u_sec: 'с', u_min: 'хв', u_hr: 'год',
    reconnect_lost: 'Зв’язок втрачено — чекаю на пристрій…', reconnect_go: 'Продовжую з місця обриву…',
    objects: 'об’єктів', of: 'з', selected: 'Вибрано', empty_found: 'Нічого не знайдено',
    empty_here: 'У цій копії порожньо', extracted: 'Видобуто: {n} → {dest}',
    extract_fail: 'Не вдалося видобути', extracted_demo: 'Видобуто об’єктів: {n} (демо)',
    extracted_demo1: 'Видобуто (демо)', err: 'Помилка', all: 'Усі', place: 'Місце',
    all_places: 'Усі місця', close: 'Закрити', pv_file: 'Видобути файл', pv_txt: 'Видобути .txt',
    pv_vcf: 'Видобути .vcf', pv_csv: 'Видобути в .csv', pv_m4a: 'Видобути .m4a', pv_conv: 'Видобути листування',
    no_date: 'Без дати',
    note_label: 'Нотатка', phone: 'телефон', email: 'e‑mail', place_field: 'місце', path_field: 'шлях',
    msg_count: '{n} повідомлень', msg_last: 'останнє', video_word: 'відео', all_day: 'весь день',
    device_not_found: 'iPhone не знайдено', connect_cable: 'Підключіть пристрій кабелем',
    connect_title: 'Підключіть iPhone', connect_s1: 'Підключіть iPhone кабелем до комп’ютера',
    connect_s2: 'Розблокуйте та натисніть «Довіряти»', connect_wait: 'Шукаю пристрій…',
    restore_confirm: 'Відновлення замінить усі дані на iPhone вмістом копії від {date}. Пристрій перезавантажиться.',
    restore_title: 'Відновлення з копії', restore_type: 'Для підтвердження введіть назву пристрою:', restore_do: 'Відновити',
    restore_pw: 'Введіть пароль шифрування резервної копії:',
    log_found: 'Знайдено пристрій: iPhone Марії', log_ready: 'Готово до роботи. Натисніть «Створити резервну копію».',
    cat_photos: 'Фото та відео', cat_messages: 'Повідомлення', cat_contacts: 'Контакти', cat_notes: 'Нотатки',
    cat_voicememos: 'Голосові нотатки', cat_calendar: 'Події календаря', cat_files: 'Усі файли',
    cat_passwords: 'Паролі', cat_appdata: 'Дані застосунків',
    fmt_photos: 'фото та відео → файлами', fmt_contacts: 'контакти → .vcf і .csv', fmt_notes: 'нотатки → .txt',
    fmt_calendar: 'події → .csv', fmt_messages: 'листування → .txt', fmt_voicememos: 'аудіо → .m4a',
    fmt_files: 'будь-які файли → як є', fmt_passwords: 'в’язка ключів → .csv', fmt_appdata: 'файли застосунку → як є',
    pw_prompt: 'Введіть пароль зашифрованої копії, щоб показати паролі:',
    pw_unlock: 'Показати', pw_show: 'Показати', pw_hide: 'Сховати', pw_copy: 'Копіювати',
    pw_copied: 'Скопійовано', pw_copied_clear: 'Скопійовано · очиститься за 30 с', pw_export_warn: 'Експорт збереже всі паролі у CSV відкритим текстом, без шифрування. Будь-хто з доступом до файлу зможе їх прочитати. Продовжити?', pw_export: 'Експорт у CSV', pw_sites: 'Сайти та застосунки', pw_wifi: 'Wi‑Fi',
    pw_binary: 'нечитабельно', pw_only_enc: 'Паролі доступні лише із зашифрованої копії.',
    pw_err_lib: 'Для читання паролів потрібен пакет iOSbackup (pip install iOSbackup).',
    pw_err_open: 'Невірний пароль або копія не зашифрована.',
    pw_err_no_keychain: 'В’язку ключів у цій копії не знайдено.',
    pw_err_empty: 'Паролів у в’язці ключів не знайдено.',
    app_need_dev: 'Підключіть iPhone — дані застосунків читаються наживо по USB.',
    app_err_lib: 'Для доступу до застосунків потрібен пакет pymobiledevice3 (pip install pymobiledevice3).',
    app_sharing: 'файловий обмін', app_extract_btn: 'Видобути дані',
    app_scope_docs: 'Лише Documents', app_scope_all: 'Увесь контейнер', app_scope_group: 'Область',
    app_exporting: 'Видобування даних застосунку…', apps_empty: 'Застосунків не знайдено',
    app_pick_hint: 'Натисніть застосунок, щоб переглянути його дані',
    app_search_ph: 'Пошук застосунку…', app_back_apps: 'Усі застосунки',
    app_up: 'Вгору', app_dir_empty: 'Тека порожня', app_loading: 'Завантаження…',
    app_extract_all: 'Видобути все', app_extract_sel0: 'Видобути вибране',
    app_extract_sel_n: 'Видобути вибране ({n})', app_folder: 'тека',
    app_add_files: 'Додати файли', app_uploading: 'Завантаження у застосунок…',
    app_uploaded: 'Додано в застосунок: {n}', app_upload_fail: 'Не вдалося додати файли',
    ab_title: 'Перенесення з Android', ab_sub: 'Фото, відео, файли та контакти → на iPhone',
    ab_open: 'Відкрити', ab_head: 'Перенесення Android → iPhone',
    imp_title: 'Імпорт фото/відео на iPhone', imp_sub: 'З комп’ютера → у медіатеку iPhone',
    imp_open: 'Імпорт', imp_progress: 'Імпорт фото/відео…',
    imp_done: 'Завантажено на iPhone: {n}', imp_none: 'У теці немає фото чи відео',
    imp_no_iphone: 'iPhone не підключено', imp_err: 'Не вдалося імпортувати',
    imp_encrypted: 'Копію зашифровано — вимкніть шифрування',
    tr_title: 'Перенесення фото/відео з іншого iPhone',
    tr_sub: 'З копії старого iPhone → на підключений', tr_open: 'Перенести',
    tr_no_backup: 'У теці немає резервної копії iPhone',
    ab_searching: 'Шукаю Android…', ab_no_dev: 'Android не знайдено',
    ab_connect_hint: 'Підключіть Android кабелем і увімкніть «Налагодження по USB».',
    ab_unauth: 'Дозвольте налагодження на телефоні',
    ab_unauth_hint: 'На екрані Android натисніть «Дозволити налагодження по USB».',
    ab_adb_missing: 'Не знайдено ADB (Android Platform Tools)',
    ab_adb_hint: 'Встановіть Android Platform Tools (adb) та увімкніть «Налагодження по USB».',
    ab_dev_line: 'Android · {model}{ver}', ab_pick: 'Що перенести',
    ab_cat_photos: 'Фото', ab_cat_videos: 'Відео', ab_cat_music: 'Музика',
    ab_cat_files: 'Файли та документи', ab_cat_contacts: 'Контакти',
    ab_to_phone: 'у «Фото» iPhone', ab_to_pc: 'на комп’ютер', ab_to_vcf: '.vcf на комп’ютер',
    ab_note: 'SMS, iMessage і листування застосунків перенести не можна — для них використайте «Move to iOS» на новому (скинутому) iPhone.',
    ab_start: 'Почати перенесення', ab_cancel: 'Скасувати', ab_nothing: 'Нічого не вибрано',
    ab_need_iphone: 'Для фото та відео підключіть iPhone.',
    ab_ph_pull_media: 'Копіюю фото та відео з Android…', ab_ph_push: 'Заливаю на iPhone…',
    ab_ph_pull_folder: 'Копіюю файли…', ab_ph_contacts: 'Збираю контакти…',
    ab_done: 'Перенесення завершено', ab_cancelled: 'Перенесення скасовано',
    ab_done_phone: '{n} фото/відео → iPhone',
    ab_done_folder: '{n} файлів → тека', ab_done_contacts: '{n} контактів → contacts.vcf',
    ab_hint_photos: 'Фото з’являться у «Фото» (інколи треба перепідключити iPhone).',
    ab_hint_vcf: 'Відкрийте contacts.vcf на iPhone (AirDrop/пошта/«Файли»), щоб додати контакти.',
    ab_retry: 'Шукати знову', ab_count: '{n} шт.',
    ab_open_folder: 'Відкрити теку', ab_skipped: 'Пропущено (вже на iPhone): {n}',
    ab_dest_note: 'Файли, музика та контакти збережуться в теку на комп’ютері — її виберете на старті.',
    ab_no_space_t: 'Недостатньо місця на iPhone',
    ab_no_space_d: 'Треба ≈ {need}, вільно {free}. Звільніть місце та спробуйте знову.',
    ab_cs1: 'Підключіть Android кабелем', ab_cs2: 'Увімкніть «Налагодження по USB» і натисніть «Дозволити»',
  },
};

const LANGS = ['ru', 'en', 'uk'];
function detectLang() {
  try {
    const saved = localStorage.getItem('vault_lang');
    if (saved && LANGS.includes(saved)) return saved;
    const n = (navigator.language || 'ru').slice(0, 2).toLowerCase();
    if (LANGS.includes(n)) return n;
  } catch (e) { /* ignore */ }
  return 'ru';
}
let LANG = detectLang();
function t(key, vars) {
  let s = (I18N[LANG] && I18N[LANG][key]) != null ? I18N[LANG][key] : (I18N.ru[key] != null ? I18N.ru[key] : key);
  if (vars) for (const k in vars) s = s.replace('{' + k + '}', vars[k]);
  return s;
}
const mon = () => MONTHS[LANG] || MONTHS.ru;
function monthYear(y, m) { return m ? mon().full[m - 1] + ' ' + y : (y || ''); }
function shortDate(m, d) { return (m && d) ? d + ' ' + mon().short[m - 1] : ''; }
function catTitle(key) { return t('cat_' + key); }
function itemDate(it) { return it.month && it.day ? shortDate(it.month, it.day) : (it.date || ''); }
const KIND_MAP = {
  en: { 'мессенджер': 'messenger', 'система': 'system', 'документы': 'documents', 'настройки': 'settings',
    'медиа': 'media', 'приложение': 'app', 'почта': 'mail', 'браузер': 'browser', 'здоровье': 'health' },
  uk: { 'мессенджер': 'месенджер', 'система': 'система', 'документы': 'документи', 'настройки': 'налаштування',
    'медиа': 'медіа', 'приложение': 'застосунок', 'почта': 'пошта', 'браузер': 'браузер', 'здоровье': 'здоров’я' },
};
function kindLabel(k) { const m = KIND_MAP[LANG]; return (m && m[k]) || k; }

// Применить текущий язык ко всей статике + динамике на экране
function applyI18n() {
  document.documentElement.lang = LANG;
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  document.querySelectorAll('[data-i18n-al]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAl)); });
  // переключатель языка
  document.querySelectorAll('#langSw [data-lang]').forEach((b) => {
    const active = b.dataset.lang === LANG;
    b.classList.toggle('on', active);
    b.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  // статус подключения
  const chip = $('#statusChip');
  if (chip) $('#statusText').textContent = chip.classList.contains('off') ? t('status_off') : t('status_on');
  // устройство / хранилище
  if (STATE.demo) {
    setSampleDevice();
  } else if (STATE.hasDevice) {
    if (STATE.deviceStorage) {
      $('#storageText').innerHTML = t('storage_used',
        { u: `<b>${fmtSize(STATE.deviceStorage.used)}</b>`, t: fmtSize(STATE.deviceStorage.capacity) });
      const _p = Math.min(100, Math.round(STATE.deviceStorage.used / STATE.deviceStorage.capacity * 100));
      const _sp = $('#storagePct'); if (_sp) _sp.textContent = _p + '%';
    }
  } else {
    $('#deviceName').textContent = t('device_not_found');
    $('#deviceSub').textContent = t('connect_cable');
  }
  // список копий (локализуются «последняя», кнопки, счётчик)
  if (STATE.backups && STATE.backups.length) renderBackups(STATE.backups);
  // баннер обновления, если показан
  if (UPD && $('#updateBar') && !$('#updateBar').classList.contains('hide')) {
    const v = $('#ubVer');
    if (v) v.textContent = UPD.version ? t('upd_new', { v: UPD.version }) : '';
  }
  // «О программе» — версия
  setAboutVer();
  // панель моста Android, если открыта
  if ($('#androidPanel') && !$('#androidPanel').classList.contains('hide')) {
    abRender(); abUpdateBar();
  }
  // браузер копии, если открыт
  if ($('#browse') && !$('#browse').classList.contains('hide')) {
    renderRail();
    $('#brCatTitle').textContent = catTitle(BR.cat);
    $('#brFmt').textContent = t('fmt_' + BR.cat) || '';
    renderFilterBar();
    renderMain();
    updateBar();
  }
}

function setLang(lang) {
  if (!LANGS.includes(lang) || lang === LANG) return;
  LANG = lang;
  try { localStorage.setItem('vault_lang', lang); } catch (e) { /* ignore */ }
  applyI18n();
}

/* ===== Тема (светлая / тёмная) ===== */
function currentTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}
function applyTheme(th) {
  const dark = th === 'dark';
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  const tb = $('#themeBtn'); if (tb) tb.setAttribute('aria-pressed', dark ? 'true' : 'false');
  const m = $('#iconMoon'), s = $('#iconSun');
  if (m) m.classList.toggle('hide', dark);
  if (s) s.classList.toggle('hide', !dark);
  try { localStorage.setItem('vault_theme', dark ? 'dark' : 'light'); } catch (e) { /* ignore */ }
}
function toggleTheme() { applyTheme(currentTheme() === 'dark' ? 'light' : 'dark'); }

function fmtSize(n) {
  const u = UNITS[LANG] || UNITS.ru; let i = 0;
  while (n >= 1024 && i < 3) { n /= 1024; i++; }
  return (i === 0 ? n | 0 : n.toFixed(1)) + ' ' + u[i];
}
// "N МБ" / "N ГБ" из числа мегабайт — для размеров элементов
function mbLabel(mb) {
  const u = UNITS[LANG] || UNITS.ru;
  return mb >= 1024 ? (mb / 1024).toFixed(1) + ' ' + u[3] : Math.round(mb) + ' ' + u[2];
}
function pluralCopies(n) {
  if (LANG === 'en') return n + (n === 1 ? ' backup' : ' backups');
  // ru / uk — одинаковые правила
  const a = Math.abs(n) % 100, b = n % 10;
  const w = LANG === 'uk' ? ['копія', 'копії', 'копій'] : ['копия', 'копии', 'копий'];
  if (a > 10 && a < 20) return n + ' ' + w[2];
  if (b === 1) return n + ' ' + w[0];
  if (b >= 2 && b <= 4) return n + ' ' + w[1];
  return n + ' ' + w[2];
}
function nObjects(n) { return n + ' ' + t('objects'); }

let STATE = { backups: [], demo: false, hasDevice: false, deviceStorage: null };

// Демо-устройство (локализуемое имя + заглушка хранилища)
function setSampleDevice() {
  $('#deviceName').textContent = t('sample_device');
  $('#deviceSub').textContent = 'iPhone 15 Pro · iOS 18.2';
  const gb = (UNITS[LANG] || UNITS.ru)[3];
  $('#storageText').innerHTML = t('storage_used', { u: '<b>84 ' + gb + '</b>', t: '128 ' + gb });
  $('#storageBar').style.width = '66%';
  const sp = $('#storagePct'); if (sp) sp.textContent = '66%';
}

function log(msg) {
  const el = $('#logEl');
  const d = document.createElement('div');
  d.textContent = msg;
  el.appendChild(d);
  el.scrollTop = el.scrollHeight;
}

function setStatus(connected) {
  const chip = $('#statusChip');
  chip.classList.toggle('off', !connected);
  $('#statusText').textContent = connected ? t('status_on') : t('status_off');
}

/* Показать карточку устройства или экран «подключите iPhone» */
function setConnected(on) {
  const dev = $('#deviceBox'), con = $('#connectBox');
  if (dev) dev.classList.toggle('hide', !on);
  if (con) con.classList.toggle('hide', on);
  const card = dev && dev.closest('.pult');   // пульт: без устройства прячем зону действия
  if (card) card.classList.toggle('nodev', !on);
  const bb = $('#btnBackup'); if (bb) bb.disabled = !on;
  ['#btnRestore', '#btnView'].forEach((s) => { const b = $(s); if (b) b.disabled = !on; });
}

function renderBackups(list) {
  STATE.backups = list;
  const el = $('#backupsList');
  $('#backupsCount').textContent = pluralCopies(list.length);
  const lb = $('#lastBackup');   // строка статуса в пульте
  if (lb) {
    if (list.length) { lb.classList.remove('none'); lb.innerHTML = `<span class="lb-ic">${CHECK}</span>` + _aesc(t('last_backup', { date: list[0].date })); }
    else { lb.classList.add('none'); lb.textContent = t('last_backup_none'); }
  }
  el.innerHTML = '';
  if (!list.length) {
    el.innerHTML = `<div class="empty-backups">
      <div class="eb-ic">${ICON.calendar}</div>
      <b>${t('no_backups_t')}</b>
      <span>${t('no_backups_s')}</span>
    </div>`;
    return;
  }
  list.forEach((b, i) => {
    const row = document.createElement('div');
    row.className = 'row';
    const LOCK = '<svg viewBox="0 0 24 24" fill="none"><rect x="5" y="11" width="14" height="9" rx="2.2" stroke="currentColor" stroke-width="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    row.innerHTML = `
      <div class="ic">${ICON.calendar}</div>
      <div class="grow">
        <div class="t">${b.date}${i === 0 ? ` <span class="badge-new">${t('last')}</span>` : ''}${b.encrypted ? ` <span class="enc-chip" title="encrypted">${LOCK}</span>` : ''}</div>
        <div class="s">${b.size}</div>
      </div>
      <div class="hoverbtns">
        <button class="btn sm ghost" data-act="view">${t('view_short')}</button>
        <button class="btn sm ghost" data-act="restore">${t('restore')}</button>
        <button class="iconbtn sm danger" data-act="delete" aria-label="${t('delete')}" title="${t('delete')}">${ICON_TRASH}</button>
      </div>`;
    row.querySelector('[data-act="view"]').onclick = () => openBrowse(b);
    row.querySelector('[data-act="restore"]').onclick = () => doRestore(b);
    row.querySelector('[data-act="delete"]').onclick = () => doDelete(b);
    el.appendChild(row);
  });
}

async function doDelete(b) {
  if (!b) return;
  if (!confirm(t('delete_confirm', { date: b.date }))) return;
  const a = api();
  if (!a) {                                  // демо
    STATE.backups = STATE.backups.filter((x) => x !== b);
    renderBackups(STATE.backups);
    toast(t('deleted'));
    return;
  }
  try {
    const r = await a.delete_backup(b.path);
    if (r && r.ok) { toast(t('deleted')); refresh(); }
    else toast(t('delete_fail'), false);
  } catch (e) { toast(t('delete_fail'), false); }
}

function showProgress(on) {
  $('#idleBox').classList.toggle('hide', on);
  $('#progBox').classList.toggle('hide', !on);
  // во время операции нельзя менять папку и шифрование (футган)
  const cd = $('#btnChooseDir'); if (cd) cd.disabled = on;
  const et = $('#encToggle'); if (et) et.disabled = on;
}
let _annBucket = -1;  // последняя озвученная веха прогресса (шаг 20%)
function setProgress(pct, speed, done, total) {
  const bar = $('#progBar');
  bar.style.width = pct + '%';
  bar.setAttribute('aria-valuenow', Math.round(pct));
  $('#progPct').textContent = pct + '%';
  const trt = $('#turtle'); if (trt) trt.style.left = Math.max(0, Math.min(100, pct)) + '%';
  if (speed != null) $('#progSpeed').textContent = t('speed') + ': ' + fmtSize(speed) + '/s';
  if (total) $('#progSize').textContent = fmtSize(done) + ' ' + t('of') + ' ~' + fmtSize(total);
  // озвучка вехами по 20%, чтобы экранная читалка не тараторила на каждый процент
  const bucket = Math.floor(pct / 20);
  if (bucket !== _annBucket && pct < 100) {
    _annBucket = bucket;
    const live = $('#progLive');
    if (live) live.textContent = ($('#progTitle').textContent || '') + ' ' + Math.round(pct) + '%';
  }
}

/* ===== Браузер копии (извлечение файлов) ===== */
const CHECK = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M5 12.5l4.3 4.3L19 7" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CHEV = '<svg class="chev" width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="m9.5 6 6 6-6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const PLAY = '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>';
const CHEV_L = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" style="margin-right:2px"><path d="m14.5 6-6 6 6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_FOLDER = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none"><path d="M3 7.5a2 2 0 0 1 2-2h3.6l1.7 2H19a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
const ICON_FILE = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none"><path d="M6.5 3.5h7L19 9v11a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 20V5a1.5 1.5 0 0 1 1.5-1.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M13 3.5V9h5.5" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
let PW_CLEAR_T = null;  // таймер авто-очистки буфера после копирования пароля
const BR ={ path: null, date: '', cat: 'photos', q: '',
  items: {}, sel: {}, counts: {}, loaded: {},
  filter: { year: null, month: null, day: null, place: null } };

const AV = ['#0a84ff', '#30d158', '#ff8e24', '#7c5cff', '#ff445a', '#12b5c9', '#e0a000'];
function avColor(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return AV[h % AV.length]; }
function initials(n) { return n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase(); }
function byId(cat, id) { return (BR.items[cat] || []).find((x) => x.id === id); }

function toast(msg, ok = true) {
  const t = $('#toast');
  t.innerHTML = (ok ? '<span class="ok">' + CHECK + '</span>' : '') + `<span>${msg}</span>`;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 3200);
}

/* --- demo data --- */
function demoItems(cat) {
  if (cat === 'photos') {
    // период: [год, месяц(1-12), сколько, место|null]
    const spans = [
      [2026, 12, 8, 'Москва'], [2026, 12, 4, null], [2026, 11, 6, 'Сочи'],
      [2026, 8, 5, 'Тбилиси'], [2025, 12, 4, 'Москва'], [2025, 7, 3, 'Казбеги'],
    ];
    const out = []; let i = 0;
    spans.forEach(([y, m, n, place]) => {
      for (let k = 0; k < n; k++) {
        const v = i % 7 === 5;
        out.push({ id: 'p' + i, scene: 'ph' + (i % 6),
          year: y, month: m, day: 2 + (k * 3) % 26,
          place, video: v, dur: v ? '0:' + (14 + i % 40) : null,
          name: 'IMG_' + (4120 + i) + (v ? '.MOV' : '.HEIC'),
          size: v ? (38 + i % 20) : (1.4 + (i % 6) * 0.6) });
        i++;
      }
    });
    return out;
  }
  if (cat === 'contacts') {
    const d = [['Анна Соколова', '+7 916 204‑18‑77', 'anna.s@icloud.com', 'Дизайн‑студия «Контур»'],
      ['Дмитрий Орлов', '+7 925 331‑09‑45', 'd.orlov@gmail.com', ''],
      ['Мария Волкова', '+7 903 115‑62‑30', 'mv@yandex.ru', 'Клиника «Здоровье»'],
      ['Иван Петров', '+7 999 800‑44‑12', '', ''],
      ['Екатерина Белова', '+7 915 677‑23‑88', 'kate.belova@icloud.com', 'Школа №7'],
      ['Сергей Кузнецов', '+7 926 540‑11‑03', 's.kuznetsov@mail.ru', 'АО «Вектор»'],
      ['Ольга Новикова', '+7 905 219‑74‑56', 'olga.n@gmail.com', ''],
      ['Павел Морозов', '+7 968 402‑88‑19', '', 'Автосервис'],
      ['Наталья Зайцева', '+7 917 336‑50‑91', 'nzaytseva@icloud.com', ''],
      ['Алексей Лебедев', '+7 909 771‑26‑64', 'a.lebedev@yandex.ru', 'Банк']];
    return d.map((c, i) => ({ id: 'c' + i, name: c[0], phone: c[1], email: c[2], org: c[3] }));
  }
  if (cat === 'notes') {
    const d = [['Список покупок', 'Молоко, хлеб, кофе, яйца, оливковое масло…', 12, 11],
      ['Идеи для отпуска', 'Грузия весной: Тбилиси, Казбеги, винный маршрут по Кахетии…', 12, 9],
      ['Пароли Wi‑Fi', 'Дом: сеть MARIA_5G. На даче — отдельный роутер…', 12, 2],
      ['Рабочие задачи', '1. Созвон с подрядчиком\n2. Отправить макеты\n3. Счёт за ноябрь', 11, 28],
      ['Рецепт сырников', 'Творог 400 г, 1 яйцо, 2 ст.л. сахара, мука…', 11, 21],
      ['Книги к прочтению', '«Думай медленно… решай быстро», «Атомные привычки»…', 11, 14]];
    return d.map((n, i) => ({ id: 'n' + i, title: n[0], snippet: n[1].replace(/\n/g, ' '),
      text: n[1], month: n[2], day: n[3] }));
  }
  if (cat === 'messages') {
    const d = [['Анна Соколова', 'Договорились на завтра в 11 👍', 128, 12, 11],
      ['Дмитрий Орлов', 'Скинь, пожалуйста, договор', 54, 12, 10],
      ['Мама', 'Позвони, когда сможешь', 437, 12, 9],
      ['Банк', 'Код: 4821. Никому не сообщайте', 12, 12, 8],
      ['Доставка', 'Ваш заказ в пути, курьер позвонит', 7, 12, 6],
      ['Сергей Кузнецов', 'Ок, до встречи', 89, 12, 3]];
    return d.map((m, i) => ({ id: 'm' + i, name: m[0], snippet: m[1], count: m[2],
      month: m[3], day: m[4], text: m[1] }));
  }
  if (cat === 'voicememos') {
    const d = [['Идея для проекта', '2:14', 12, 11, 3.1], ['Диктофон', '0:48', 12, 7, 1.1],
      ['Лекция', '41:06', 12, 2, 38.4], ['Напоминание себе', '0:22', 11, 28, 0.5],
      ['Песня (напеть)', '1:33', 11, 19, 2.2]];
    return d.map((v, i) => ({ id: 'v' + i, name: v[0], dur: v[1], month: v[2], day: v[3], size: v[4] }));
  }
  if (cat === 'files') {
    const apps = [['WhatsApp', 'мессенджер', [['ChatStorage.sqlite', 48.2], ['Media/IMG-20261128.jpg', 2.1], ['Media/AUD-0012.opus', 0.4]]],
      ['Telegram', 'мессенджер', [['postbox/db/db_sqlite', 120.5], ['Documents/отчёт.pdf', 3.4]]],
      ['Заметки', 'система', [['NoteStore.sqlite', 12.8], ['Media/рисунок.png', 0.9]]],
      ['Файлы (iCloud Drive)', 'документы', [['Договор_2026.docx', 0.2], ['Презентация.key', 18.7], ['скан.pdf', 1.5]]],
      ['Система', 'настройки', [['Library/Preferences/com.apple.wifi.plist', 0.1], ['Library/SpringBoard/обои.cpbitmap', 4.2]]]];
    const out = []; let i = 0;
    apps.forEach(([app, kind, files]) => files.forEach(([path, size]) => {
      out.push({ id: 'f' + i, name: path.split('/').pop(), path, size, app, kind }); i++;
    }));
    return out;
  }
  if (cat === 'calendar') {
    const d = [[12, 12, 'Встреча с врачом', '10:30', 'Клиника «Здоровье»', '#0a84ff'],
      [12, 12, 'Созвон по проекту', '15:00', 'Zoom', '#30d158'],
      [14, 12, 'День рождения Анны', '', '', '#ff8e24', true],
      [18, 12, 'Рейс в Тбилиси', '07:40', 'Аэропорт SVO', '#7c5cff'],
      [24, 12, 'Семейный ужин', '19:00', 'Дома', '#ff445a']];
    return d.map((e, i) => ({ id: 'e' + i, day: e[0], month: e[1], title: e[2],
      time: e[3], loc: e[4], color: e[5], allday: !!e[6] }));
  }
  return [];
}

async function loadItems(cat) {
  if (BR.loaded[cat]) return;
  const a = api();
  let items = [];
  if (a && BR.path) {
    try { const r = await a.list_items(BR.path, cat); items = (r && r.items) || []; }
    catch (e) { items = []; }
  } else { items = demoItems(cat); }
  BR.items[cat] = items;
  BR.loaded[cat] = true;
  if (BR.counts[cat] == null) BR.counts[cat] = items.length;
}

function filtered() {
  let items = BR.items[BR.cat] || [];
  if (BR.cat === 'photos') {
    const f = BR.filter;
    if (f.year) items = items.filter((x) => x.year === f.year);
    if (f.month) items = items.filter((x) => x.month === f.month);
    if (f.day) items = items.filter((x) => x.day === f.day);
    if (f.place) items = items.filter((x) => x.place === f.place);
  }
  const q = BR.q.trim().toLowerCase();
  if (!q) return items;
  return items.filter((it) => [it.name, it.title, it.snippet, it.phone, it.email,
    it.org, it.place, it.path, it.app].filter(Boolean).join(' ').toLowerCase().includes(q));
}

async function openBrowse(b) {
  BR.path = (b && b.path) || null;
  BR.date = (b && b.date) || '';
  BR.cat = 'photos'; BR.q = '';
  BR.filter = { year: null, month: null, day: null, place: null };
  BR.items = {}; BR.loaded = {}; BR.counts = {};
  BR.sel = {}; CATS.forEach((c) => { BR.sel[c.key] = new Set(); });
  BR.enc = !!(b && b.encrypted);
  BR.pw = { loaded: false, items: [], wifi: [], shown: new Set() };
  BR.app = { loaded: false, apps: [], scope: 'all', q: '',
    view: 'list', bundle: null, name: '', path: '/', entries: [], sel: new Set() };
  $('#brDate').textContent = BR.date || '—';
  $('#brSearch').value = '';
  // counts for the rail
  const a = api();
  if (a && BR.path) {
    try { const r = await a.categories(BR.path);
      if (r && r.cats) r.cats.forEach((c) => { BR.counts[c.key] = c.count; });
      else if (r && r.error) { renderRail(); $('#brScroll').innerHTML = emptyState(r.error); }
    } catch (e) { /* ignore */ }
  } else {
    CATS.forEach((c) => { BR.counts[c.key] = demoItems(c.key).length; });
    // у паролей и данных приложений своё демо-наполнение — считаем их отдельно
    const dp = demoPasswords(); BR.counts.passwords = dp.items.length + dp.wifi.length;
    BR.counts.appdata = demoApps().length;
  }
  renderRail();
  await selectCat('photos');
  $('#browse').classList.remove('hide', 'closing');
}
function closeBrowse() { closePanel($('#browse')); }

// плавное закрытие полноэкранной панели
function closePanel(el) {
  if (!el) return;
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) { el.classList.add('hide'); return; }
  el.classList.add('closing');
  setTimeout(() => { el.classList.add('hide'); el.classList.remove('closing'); }, 230);
}

let CAPS = { appdata: true, passwords: true };
function railCats() {
  // В реальном приложении прячем разделы, для которых нет библиотеки.
  // В демо (без api) показываем всё.
  if (!api()) return CATS;
  return CATS.filter((c) =>
    (c.key !== 'passwords' || CAPS.passwords) &&
    (c.key !== 'appdata' || CAPS.appdata));
}

function renderRail() {
  $('#brRail').innerHTML = railCats().map((c) => `
    <button class="catbtn ${c.key === BR.cat ? 'on' : ''}" data-cat="${c.key}" ${c.key === BR.cat ? 'aria-current="page"' : ''}>
      <div class="ic ${c.cls}">${ICON[c.icon]}</div>
      <div class="cn"><b>${catTitle(c.key)}</b><span>${BR.counts[c.key] != null ? nObjects(BR.counts[c.key]) : '—'}</span></div>
    </button>`).join('');
  $('#brRail').querySelectorAll('[data-cat]').forEach((btn) => {
    btn.onclick = () => selectCat(btn.dataset.cat);
  });
}

async function selectCat(cat) {
  BR.cat = cat; BR.q = ''; $('#brSearch').value = '';
  BR.filter = { year: null, month: null, day: null, place: null };
  const _sb = document.querySelector('#browse .search');  // у app-data своё поле поиска — прячем дублирующее шапочное
  if (_sb) _sb.classList.toggle('hide', cat === 'appdata');
  const _sc = $('#brScroll');
  if (_sc) { _sc.classList.remove('cat-in'); void _sc.offsetWidth; _sc.classList.add('cat-in'); }
  $('#brCatTitle').textContent = catTitle(cat);
  $('#brFmt').textContent = t('fmt_' + cat) || '';
  renderRail();
  renderFilterBar();
  if (cat === 'passwords') { setSelUI(false); return selectPasswords(); }
  if (cat === 'appdata') { setSelUI(false); return selectAppData(); }
  setSelUI(true);
  $('#brScroll').innerHTML = skeletonHTML(cat);
  await loadItems(cat);
  renderFilterBar();
  renderMain();
  updateBar();
}

function setSelUI(on) {
  const all = $('#brAll'); if (all) all.style.visibility = on ? '' : 'hidden';
  const bar = document.querySelector('.bbar'); if (bar) bar.style.display = on ? '' : 'none';
}

/* --- фильтр-плашка: год / месяц / день / место --- */
function renderFilterBar() {
  const bar = $('#brFilter');
  if (BR.cat !== 'photos') { bar.classList.add('hide'); bar.innerHTML = ''; return; }
  const items = BR.items.photos || [];
  const f = BR.filter;
  const uniq = (a) => [...new Set(a)];
  const chip = (label, attrs, on, back) =>
    `<button class="fchip ${on ? 'on' : ''} ${back ? 'back' : ''}" ${attrs} aria-pressed="${on ? 'true' : 'false'}">${label}</button>`;
  let chips = '';
  if (!f.year) {
    const years = uniq(items.map((x) => x.year)).filter(Boolean).sort((a, b) => b - a);
    chips += chip(t('all'), 'data-all="1"', true, false);
    years.forEach((y) => { chips += chip(String(y), `data-year="${y}"`, false, false); });
  } else if (!f.month) {
    chips += chip('‹ ' + f.year, 'data-all="1"', false, true);
    const months = uniq(items.filter((x) => x.year === f.year).map((x) => x.month))
      .filter(Boolean).sort((a, b) => b - a);
    months.forEach((m) => { chips += chip(mon().full[m - 1], `data-year="${f.year}" data-month="${m}"`, false, false); });
  } else if (!f.day) {
    chips += chip('‹ ' + mon().full[f.month - 1] + ' ' + f.year, `data-year="${f.year}"`, false, true);
    const days = uniq(items.filter((x) => x.year === f.year && x.month === f.month).map((x) => x.day))
      .filter(Boolean).sort((a, b) => a - b);
    days.forEach((d) => { chips += chip(String(d), `data-year="${f.year}" data-month="${f.month}" data-day="${d}"`, false, false); });
  } else {
    chips += chip(`‹ ${f.day} ${mon().short[f.month - 1]} ${f.year}`, `data-year="${f.year}" data-month="${f.month}"`, false, true);
  }

  // место — только если у фото есть геоданные
  const places = uniq(items.map((x) => x.place).filter(Boolean));
  let place = '';
  if (places.length) {
    place = `<div class="placewrap">
      <button class="placepill ${f.place ? 'on' : ''}" id="brPlacePill">${PIN}${f.place || t('place')}</button>
      <div class="placemenu hide" id="brPlaceMenu">
        <button data-place="" class="${!f.place ? 'on' : ''}" aria-pressed="${!f.place ? 'true' : 'false'}"><span class="pdot" aria-hidden="true"></span>${t('all_places')}</button>
        ${places.map((p) => `<button data-place="${p}" class="${f.place === p ? 'on' : ''}" aria-pressed="${f.place === p ? 'true' : 'false'}"><span class="pdot" aria-hidden="true"></span>${p}</button>`).join('')}
      </div></div>`;
  }

  bar.classList.remove('hide');
  bar.innerHTML = `<div class="fscroll">${chips}</div>${place}`;
  bar.querySelectorAll('.fchip').forEach((b) => { b.onclick = () => {
    const d = b.dataset;
    if (d.all) setPeriod(null, null, null);
    else setPeriod(d.year ? +d.year : null, d.month ? +d.month : null, d.day ? +d.day : null);
  }; });
  const pill = $('#brPlacePill');
  if (pill) {
    pill.onclick = (e) => { e.stopPropagation(); $('#brPlaceMenu').classList.toggle('hide'); };
    bar.querySelectorAll('#brPlaceMenu button').forEach((b) => {
      b.onclick = () => { setPlace(b.dataset.place || null); };
    });
  }
}

function setPeriod(year, month, day) {
  BR.filter.year = year; BR.filter.month = month; BR.filter.day = day;
  renderFilterBar(); renderMain(); updateBar();
}
function setPlace(place) {
  BR.filter.place = place;
  renderFilterBar(); renderMain(); updateBar();
}

function skeletonHTML(cat) {
  if (cat === 'photos') {
    return '<div class="skel-grid">' + Array.from({ length: 12 },
      () => '<div class="skel"></div>').join('') + '</div>';
  }
  const row = '<div class="skel-row"><div class="skel a"></div>' +
    '<div class="tx"><div class="skel l1"></div><div class="skel l2"></div></div></div>';
  return '<div class="skel-list">' + row.repeat(7) + '</div>';
}

function emptyState(msg) {
  return `<div class="empty">
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none"><rect x="4" y="5" width="16" height="15" rx="3" stroke="currentColor" stroke-width="1.6"/><path d="M4 9h16" stroke="currentColor" stroke-width="1.6"/></svg>
    <p>${msg}</p></div>`;
}

function renderMain() {
  const items = filtered();
  const f = BR.filter;
  const narrowed = BR.q || (BR.cat === 'photos' && (f.year || f.month || f.day || f.place));
  $('#brCatSub').textContent = narrowed
    ? `${items.length} ${t('of')} ${BR.counts[BR.cat] ?? items.length}`
    : nObjects(BR.counts[BR.cat] ?? items.length);
  if (!items.length) {
    $('#brScroll').innerHTML = emptyState(BR.q ? t('empty_found') : t('empty_here'));
    return;
  }
  ({ photos: renderPhotos, contacts: renderContacts, notes: renderNotes,
    calendar: renderCalendar, messages: renderMessages, voicememos: renderVoiceMemos,
    files: renderFiles }[BR.cat] || renderContacts)(items);
  staggerIn();
}

function staggerIn() {
  const nodes = $('#brScroll').querySelectorAll('.tile, .irow, .ev');
  if (nodes.length > 80) return;  // большие списки не анимируем поэлементно
  nodes.forEach((n, i) => {
    n.style.animationDelay = Math.min(i, 24) * 22 + 'ms';
    n.classList.add('anim-in');
  });
}

// a11y: атрибуты чекбокса выбора у строки списка (сам чекбокс — .ck)
function _ckA(name, selected) {
  return `role="checkbox" tabindex="0" aria-checked="${selected ? 'true' : 'false'}" aria-label="${_aesc(t('select_item') + (name ? ': ' + name : ''))}"`;
}
// a11y: выбираемый элемент целиком (плитка фото / событие) = чекбокс с полной подписью
function _selA(label, selected) {
  return `role="checkbox" tabindex="0" aria-checked="${selected ? 'true' : 'false'}" aria-label="${_aesc(label)}"`;
}

function renderMessages(items) {
  const sel = BR.sel.messages;
  $('#brScroll').innerHTML = '<div class="ilist">' + items.map((m) => `
    <div class="irow ${sel.has(m.id) ? 'sel' : ''}" data-id="${m.id}">
      <span class="ck" data-pick ${_ckA(m.name, sel.has(m.id))}></span>
      <div class="avatar" style="background:${avColor(m.name)}">${initials(m.name)}</div>
      <div class="main"><b>${m.name}</b><span>${m.snippet}</span></div>
      <span class="when">${m.count} · ${itemDate(m)}</span>
    </div>`).join('') + '</div>';
  wireRows('messages', (m) => openMessage(m));
}

function renderVoiceMemos(items) {
  const sel = BR.sel.voicememos;
  $('#brScroll').innerHTML = '<div class="ilist">' + items.map((v) => `
    <div class="irow ${sel.has(v.id) ? 'sel' : ''}" data-id="${v.id}">
      <span class="ck" data-pick ${_ckA(v.name, sel.has(v.id))}></span>
      <div class="ntag" style="background:rgba(124,92,255,.12);color:#7c5cff">${ICON.mic}</div>
      <div class="main"><b>${v.name}</b><span>${v.dur ? v.dur + ' · ' : ''}${mbLabel(v.size)}</span></div>
      <span class="when">${itemDate(v)}</span>
    </div>`).join('') + '</div>';
  wireRows('voicememos', (v) => openVoiceMemo(v));
}

function renderFiles(items) {
  const sel = BR.sel.files;
  const groups = [];
  items.forEach((f) => {
    let g = groups.find((x) => x.app === f.app);
    if (!g) { g = { app: f.app, kind: f.kind, files: [] }; groups.push(g); }
    g.files.push(f);
  });
  $('#brScroll').innerHTML = groups.map((g) => `
    <div class="grp-h">${g.app} <span style="color:var(--faint);font-weight:600">· ${kindLabel(g.kind)}</span></div>
    <div class="ilist">${g.files.map((f) => `
      <div class="irow ${sel.has(f.id) ? 'sel' : ''}" data-id="${f.id}">
        <span class="ck" data-pick ${_ckA(f.name, sel.has(f.id))}></span>
        <div class="ntag" style="background:rgba(10,132,255,.09);color:var(--accent)">${ICON.doc}</div>
        <div class="main"><b>${f.name}</b><span>${f.path}</span></div>
        <span class="when">${mbLabel(f.size)}</span>
      </div>`).join('')}</div>`).join('');
  wireRows('files', (f) => openFile(f));
}

function renderPhotos(items) {
  const sel = BR.sel.photos; let html = '', cur = null;
  items.forEach((it) => {
    const g = it.month ? monthYear(it.year, it.month) : t('no_date');
    if (g !== cur) { cur = g; html += `<div class="grp-h">${cur}</div>`; }
    const lbl = (it.video ? t('a_video') : t('a_photo')) + ', ' + g + (it.video && it.dur ? ', ' + it.dur : '');
    html += `<div class="tile ${sel.has(it.id) ? 'sel' : ''}" data-id="${it.id}" ${_selA(lbl, sel.has(it.id))}>
      <div class="scene ${it.scene}" aria-hidden="true"></div>
      <div class="pick" aria-hidden="true">${CHECK}</div>
      <button class="zoom" data-zoom="${it.id}" aria-label="${_aesc(t('open_item'))}">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M9 4H5a1 1 0 0 0-1 1v4m11-5h4a1 1 0 0 1 1 1v4M9 20H5a1 1 0 0 1-1-1v-4m11 5h4a1 1 0 0 0 1-1v-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      </button>
      ${it.video ? `<div class="vid">▶ ${it.dur}</div>` : ''}
    </div>`;
  });
  $('#brScroll').innerHTML = `<div class="grid">${html}</div>`;
  $('#brScroll').querySelectorAll('.tile').forEach((t) => {
    t.onclick = (e) => { if (e.target.closest('[data-zoom]')) return; toggleSel('photos', t.dataset.id); };
  });
  $('#brScroll').querySelectorAll('[data-zoom]').forEach((z) => {
    z.onclick = (e) => { e.stopPropagation(); openPhoto(byId('photos', z.dataset.zoom)); };
  });
}

function renderContacts(items) {
  const sel = BR.sel.contacts;
  $('#brScroll').innerHTML = '<div class="ilist">' + items.map((c) => `
    <div class="irow ${sel.has(c.id) ? 'sel' : ''}" data-id="${c.id}">
      <span class="ck" data-pick ${_ckA(c.name, sel.has(c.id))}></span>
      <div class="avatar" style="background:${avColor(c.name)}">${initials(c.name)}</div>
      <div class="main"><b>${c.name}</b><span>${c.phone || c.email || '—'}</span></div>
      ${CHEV}
    </div>`).join('') + '</div>';
  wireRows('contacts', (c) => openContact(c));
}

function renderNotes(items) {
  const sel = BR.sel.notes;
  $('#brScroll').innerHTML = '<div class="ilist">' + items.map((n) => `
    <div class="irow ${sel.has(n.id) ? 'sel' : ''}" data-id="${n.id}">
      <span class="ck" data-pick ${_ckA(n.title, sel.has(n.id))}></span>
      <div class="ntag">${ICON.notes}</div>
      <div class="main"><b>${n.title}</b><span>${n.snippet}</span></div>
      <span class="when">${itemDate(n)}</span>
    </div>`).join('') + '</div>';
  wireRows('notes', (n) => openNote(n));
}

function renderCalendar(items) {
  const sel = BR.sel.calendar; const days = [];
  items.forEach((e) => { const k = e.day + '-' + (e.month || e.mon);
    let g = days.find((d) => d.k === k); if (!g) { g = { k, day: e.day, month: e.month, mon: e.mon, ev: [] }; days.push(g); } g.ev.push(e); });
  $('#brScroll').innerHTML = days.map((g) => `
    <div class="cal-day">
      <div class="cal-date"><div class="d">${g.day}</div><div class="m">${g.month ? mon().short[g.month - 1] : g.mon}</div></div>
      <div class="cal-ev">${g.ev.map((e) => `
        <div class="ev ${sel.has(e.id) ? 'sel' : ''}" data-id="${e.id}">
          <div class="cbar" style="background:${e.color}"></div>
          <div class="main"><b>${e.title}</b><span>${e.allday ? t('all_day') : e.time}${e.loc ? ' · ' + e.loc : ''}</span></div>
          <span class="ck" data-pick ${_ckA(e.title, sel.has(e.id))}></span>
        </div>`).join('')}</div>
    </div>`).join('');
  $('#brScroll').querySelectorAll('.ev').forEach((row) => {
    row.onclick = (e) => { if (e.target.closest('[data-pick]')) { toggleSel('calendar', row.dataset.id); return; }
      openEvent(byId('calendar', row.dataset.id)); };
  });
}

function wireRows(cat, onOpen) {
  $('#brScroll').querySelectorAll('.irow').forEach((row) => {
    row.onclick = (e) => {
      if (e.target.closest('[data-pick]')) { toggleSel(cat, row.dataset.id); return; }
      onOpen(byId(cat, row.dataset.id));
    };
  });
}

function _node(id) {
  const sel = window.CSS && CSS.escape ? CSS.escape(id) : id;
  return $('#brScroll').querySelector(`[data-id="${sel}"]`);
}
function toggleSel(cat, id) {
  const s = BR.sel[cat];
  const add = !s.has(id);
  if (add) s.add(id); else s.delete(id);
  const el = _node(id);
  if (el) { el.classList.toggle('sel', add); _setChecked(el, add); }  // без перерисовки — анимация не мигает
  updateBar();
}
// a11y: держим aria-checked в синхроне с выбором (элемент-чекбокс или его .ck внутри)
function _setChecked(el, on) {
  const ck = el.matches('[role="checkbox"]') ? el : el.querySelector('[role="checkbox"]');
  if (ck) ck.setAttribute('aria-checked', on ? 'true' : 'false');
}

function updateBar() {
  const s = BR.sel[BR.cat]; const n = s.size;
  const info = $('#brInfo'), btn = $('#brExtract');
  const hasSize = ['photos', 'voicememos', 'files'].includes(BR.cat);
  if (hasSize && n) {
    let mb = 0; s.forEach((id) => { const it = byId(BR.cat, id); if (it && it.size) mb += it.size; });
    info.innerHTML = `${t('selected')}: <b>${n}</b> · ~${mbLabel(mb)}`;
  } else info.innerHTML = n ? `${t('selected')}: <b>${n}</b>` : t('nothing_sel');
  btn.disabled = !n;
  btn.textContent = n ? `${t('extract_sel')} (${n})` : t('extract_sel');
  const items = filtered();
  const all = items.length && items.every((it) => s.has(it.id));
  $('#brAllCk').classList.toggle('on', !!all);
  $('#brAll') && $('#brAll').setAttribute('aria-checked', all ? 'true' : 'false');
}

function toggleAll() {
  const s = BR.sel[BR.cat]; const items = filtered();
  const all = items.length && items.every((it) => s.has(it.id));
  items.forEach((it) => { if (all) s.delete(it.id); else s.add(it.id); });
  $('#brScroll').querySelectorAll('[data-id]').forEach((el) => {
    const on = s.has(el.dataset.id); el.classList.toggle('sel', on); _setChecked(el, on);
  });
  updateBar();
}

async function extractSelected() {
  const cat = BR.cat; const ids = [...BR.sel[cat]];
  if (!ids.length) return;
  const a = api();
  if (a) {
    const r = await a.extract_items(BR.path, cat, ids);
    if (r && r.cancelled) return;
    if (r && r.n != null) toast(t('extracted', { n: r.n, dest: r.dest }));
    else toast((r && r.error) || t('extract_fail'), false);
  } else {
    toast(t('extracted_demo', { n: ids.length }));
  }
}

/* ===== Пароли (Keychain из зашифрованной копии) ===== */
function demoPasswords() {
  const items = [
    { kind: 'site', service: 'apple.com', account: 'maria@icloud.com', password: 'S3cre7!apple', readable: true },
    { kind: 'app', service: 'Instagram', account: 'maria.k', password: 'ig_pass_2026', readable: true },
    { kind: 'site', service: 'gmail.com', account: 'maria.k@gmail.com', password: 'G00gle-mail!', readable: true },
    { kind: 'app', service: 'Telegram', account: '+7 916 204‑18‑77', password: '', readable: false },
    { kind: 'site', service: 'github.com', account: 'mariadev', password: 'gh_Pat_x92!', readable: true },
    { kind: 'site', service: 'netflix.com', account: 'maria@icloud.com', password: 'N3tflix2026', readable: true },
  ];
  const wifi = [
    { kind: 'wifi', service: 'AirPort', account: 'MARIA_5G', password: 'home-wifi-8891', readable: true },
    { kind: 'wifi', service: 'AirPort', account: 'Dacha_2G', password: 'summer2025', readable: true },
    { kind: 'wifi', service: 'AirPort', account: 'CoffeeHouse', password: '', readable: false },
  ];
  return { items, wifi };
}

async function selectPasswords() {
  const scroll = $('#brScroll');
  const a = api();
  if (BR.pw.loaded) return renderPasswords();
  if (!a) {  // демо
    const d = demoPasswords();
    BR.pw.items = d.items; BR.pw.wifi = d.wifi; BR.pw.loaded = true;
    return renderPasswords();
  }
  if (BR.enc === false) {  // копия не зашифрована
    scroll.innerHTML = emptyState(t('pw_only_enc'));
    return;
  }
  scroll.innerHTML = passwordPrompt();
  const inp = $('#pwUnlockInput'), btn = $('#pwUnlockBtn');
  const go = async () => {
    const pw = inp.value;
    if (!pw) { inp.focus(); return; }
    btn.disabled = true; btn.textContent = '…';
    const r = await a.read_passwords(BR.path, pw);
    btn.disabled = false; btn.textContent = t('pw_unlock');
    if (r && r.error) { $('#pwErr').textContent = pwErr(r.error); return; }
    BR.pw.items = (r && r.items) || []; BR.pw.wifi = (r && r.wifi) || [];
    BR.pw.loaded = true; renderPasswords();
  };
  btn.onclick = go;
  inp.onkeydown = (e) => { if (e.key === 'Enter') go(); };
  inp.focus();
}

function pwErr(code) {
  return ({ lib_missing: t('pw_err_lib'), open: t('pw_err_open'),
    no_keychain: t('pw_err_no_keychain'), empty: t('pw_err_empty'),
    parse: t('pw_err_no_keychain') })[code] || t('err');
}

function passwordPrompt() {
  return `<div class="pwprompt">
    <div class="pwp-ic">${ICON.key}</div>
    <p>${t('pw_prompt')}</p>
    <div class="pwp-row">
      <input id="pwUnlockInput" type="password" placeholder="••••••••" autocomplete="off">
      <button class="btn sm" id="pwUnlockBtn">${t('pw_unlock')}</button>
    </div>
    <div class="pwp-err" id="pwErr"></div>
  </div>`;
}

function renderPasswords() {
  const { items, wifi } = BR.pw;
  const total = items.length + wifi.length;
  $('#brCatSub').textContent = nObjects(total);
  BR.counts.passwords = total;
  if (!total) { $('#brScroll').innerHTML = emptyState(t('pw_err_empty')); return; }
  const esc = (s) => (s || '').replace(/[&<>"]/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const idx = { n: 0 };
  const row = (r, icon) => {
    const i = idx.n++;
    const shown = BR.pw.shown.has(i);
    const pw = r.readable
      ? `<span class="pw-dot${shown ? ' show' : ''}" data-pw="${i}">${shown ? esc(r.password) : '••••••••'}</span>
         <button class="pw-eye" data-eye="${i}" aria-label="${shown ? t('pw_hide') : t('pw_show')}" title="${shown ? t('pw_hide') : t('pw_show')}">${shown ? ICON_EYE_OFF : ICON_EYE}</button>
         <button class="pw-copy" data-copy="${esc(r.password)}" aria-label="${t('pw_copy')}" title="${t('pw_copy')}">${ICON_COPY}</button>`
      : `<span class="pw-dot muted">${t('pw_binary')}</span>`;
    return `<div class="pw-row">
      <div class="pw-ic">${icon}</div>
      <div class="pw-main"><b>${esc(r.service) || '—'}</b><span>${esc(r.account)}</span></div>
      <div class="pw-secret">${pw}</div>
    </div>`;
  };
  const exportBtn = `<button class="btn sm ghost" id="pwExport">${ICON_DL}${t('pw_export')}</button>`;
  const secHead = (label, withBtn) => `<div class="pw-sec${withBtn ? ' pw-sec-head' : ''}"><span>${label}</span>${withBtn ? exportBtn : ''}</div>`;
  let html = ''; let firstHead = true;
  if (items.length) { html += secHead(t('pw_sites'), true) + `<div class="pw-list">${items.map((r) => row(r, ICON.key)).join('')}</div>`; firstHead = false; }
  if (wifi.length) { html += secHead(t('pw_wifi'), firstHead) + `<div class="pw-list">${wifi.map((r) => row(r, ICON_WIFI)).join('')}</div>`; }
  renderRail();
  const scroll = $('#brScroll');
  scroll.innerHTML = html;
  scroll.querySelectorAll('[data-eye]').forEach((b) => b.onclick = () => {
    const i = +b.dataset.eye; if (BR.pw.shown.has(i)) BR.pw.shown.delete(i); else BR.pw.shown.add(i);
    renderPasswords();
  });
  scroll.querySelectorAll('[data-copy]').forEach((b) => b.onclick = () => {
    const val = b.dataset.copy;
    try { navigator.clipboard.writeText(val); } catch (e) { /* no-op */ }
    toast(t('pw_copied_clear'));
    clearTimeout(PW_CLEAR_T);  // авто-очистка буфера через 30 с, если там всё ещё этот пароль
    PW_CLEAR_T = setTimeout(async () => {
      try { if ((await navigator.clipboard.readText()) === val) await navigator.clipboard.writeText(''); } catch (e) { /* нет доступа к буферу — не трогаем */ }
    }, 30000);
  });
  const exp = $('#pwExport');
  if (exp) exp.onclick = async () => {
    if (!confirm(t('pw_export_warn'))) return;  // CSV — открытый текст
    const all = [...BR.pw.items, ...BR.pw.wifi];
    const a = api();
    if (!a) { toast(t('extracted_demo1')); return; }
    const r = await a.export_passwords(all);
    if (r && r.cancelled) return;
    if (r && r.n != null) toast(t('extracted', { n: r.n, dest: r.dest }));
    else toast((r && r.error) || t('extract_fail'), false);
  };
  staggerIn();
}

/* ===== Данные приложений (живой доступ по USB) ===== */
function demoApps() {
  return [
    { bundle: 'com.burbn.instagram', name: 'Instagram', version: '312.0', sharing: false },
    { bundle: 'net.whatsapp.WhatsApp', name: 'WhatsApp', version: '24.3', sharing: true },
    { bundle: 'com.google.ios.youtube', name: 'YouTube', version: '19.12', sharing: false },
    { bundle: 'ph.telegra.Telegraph', name: 'Telegram', version: '10.9', sharing: true },
    { bundle: 'com.spotify.client', name: 'Spotify', version: '8.9', sharing: false },
    { bundle: 'com.toyopagroup.picaboo', name: 'Snapchat', version: '12.6', sharing: false },
    { bundle: 'com.apple.mobilenotes', name: 'Заметки', version: '—', sharing: true },
  ];
}

async function selectAppData() {
  const scroll = $('#brScroll');
  const a = api();
  BR.app.view = 'list'; BR.app.sel = new Set(); BR.app.bundle = null;  // всегда входим со списка
  if (!a) {  // демо
    BR.app.apps = demoApps(); BR.app.loaded = true;
    return renderAppData();
  }
  scroll.innerHTML = skeletonHTML('files');
  const r = await a.apps_list();
  if (r && r.error) {
    scroll.innerHTML = emptyState(r.error === 'lib_missing' ? t('app_err_lib')
      : (r.error === 'Устройство не найдено' ? t('app_need_dev') : r.error));
    return;
  }
  BR.app.apps = (r && r.apps) || []; BR.app.loaded = true;
  renderAppData();
}

const _aesc = (s) => (s || '').replace(/[&<>"]/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function renderAppData() {
  if (BR.app.view === 'browse') return renderAppBrowse();
  renderAppList();
}

/* --- список приложений --- */
function renderAppList() {
  const q = (BR.app.q || '').trim().toLowerCase();
  const all = BR.app.apps;
  const apps = q ? all.filter((ap) => (ap.name + ' ' + ap.bundle).toLowerCase().includes(q)) : all;
  $('#brCatSub').textContent = nObjects(all.length);
  BR.counts.appdata = all.length;
  renderRail();
  const scope = BR.app.scope;
  const toggle = `<div class="app-scope" role="group" aria-label="${_aesc(t('app_scope_group'))}">
    <button class="seg ${scope === 'all' ? 'on' : ''}" data-scope="all" aria-pressed="${scope === 'all' ? 'true' : 'false'}">${t('app_scope_all')}</button>
    <button class="seg ${scope === 'docs' ? 'on' : ''}" data-scope="docs" aria-pressed="${scope === 'docs' ? 'true' : 'false'}">${t('app_scope_docs')}</button>
  </div>`;
  const search = `<input id="appSearch" class="app-search" type="search" aria-label="${_aesc(t('app_search_ph'))}" placeholder="${t('app_search_ph')}" value="${_aesc(BR.app.q)}">`;
  const scroll = $('#brScroll');
  if (!all.length) { scroll.innerHTML = emptyState(t('apps_empty')); return; }
  const list = apps.map((ap) => `
    <div class="app-row" data-bundle="${_aesc(ap.bundle)}" data-name="${_aesc(ap.name)}" role="button" tabindex="0" aria-label="${_aesc(ap.name + ', ' + ap.bundle)}">
      <div class="app-ic" style="background:${avColor(ap.name)}" aria-hidden="true">${_aesc(initials(ap.name))}</div>
      <div class="app-main"><b>${_aesc(ap.name)}</b><span>${_aesc(ap.bundle)}${ap.version ? ' · ' + _aesc(ap.version) : ''}${ap.sharing ? ' · ' + t('app_sharing') : ''}</span></div>
      <button class="btn sm ghost app-get" data-bundle="${_aesc(ap.bundle)}" aria-label="${_aesc(t('app_extract_btn') + ': ' + ap.name)}">${ICON_DL}${t('app_extract_btn')}</button>
      <span aria-hidden="true">${CHEV}</span>
    </div>`).join('') || emptyState(t('empty_found'));
  scroll.innerHTML = `<div class="app-head"><span class="app-hint">${t('app_pick_hint')}</span>${toggle}</div>${search}<div class="app-list">${list}</div>`;
  const si = $('#appSearch');
  if (si) si.oninput = (e) => { BR.app.q = e.target.value; const f = $('#brScroll .app-list'); if (f) renderAppList(); };
  scroll.querySelectorAll('[data-scope]').forEach((b) => b.onclick = () => { BR.app.scope = b.dataset.scope; renderAppList(); });
  scroll.querySelectorAll('.app-get').forEach((b) => b.onclick = (e) => { e.stopPropagation(); doAppExtract(b.dataset.bundle); });
  scroll.querySelectorAll('.app-row').forEach((r) => {
    const open = () => openAppDir(r.dataset.bundle, r.dataset.name, '/');
    r.onclick = open;
    r.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
  });
  staggerIn();
}

/* извлечь всё приложение целиком (кнопка в строке) */
async function doAppExtract(bundle) {
  const a = api();
  if (!a) { toast(t('extracted_demo1')); return; }
  const r = await a.app_extract(bundle, '/', BR.app.scope === 'docs');
  if (r && r.cancelled) return;
  if (r && r.error) { toast(r.error, false); return; }
  if (r && r.started) toast(t('app_exporting'));
}

/* --- браузер внутри приложения --- */
async function openAppDir(bundle, name, path) {
  BR.app.view = 'browse';
  BR.app.bundle = bundle;
  if (name) BR.app.name = name;
  BR.app.path = path || '/';
  BR.app.entries = null;             // null = идёт загрузка
  BR.app.sel = new Set();
  renderAppBrowse();
  const a = api();
  let entries;
  if (!a) { entries = demoAppTree(bundle, BR.app.path); }
  else {
    const r = await a.app_browse(bundle, BR.app.path, BR.app.scope === 'docs');
    if (r && r.error) { BR.app.entries = []; BR.app._err = r.error; return renderAppBrowse(); }
    entries = (r && r.entries) || [];
  }
  if (BR.app.view !== 'browse' || BR.app.path !== (path || '/')) return; // ушли
  BR.app._err = null;
  BR.app.entries = entries;
  renderAppBrowse();
}

function appExitBrowse() { BR.app.view = 'list'; BR.app.bundle = null; BR.app.entries = []; renderAppList(); }

function renderAppBrowse() {
  const scroll = $('#brScroll');
  const path = BR.app.path || '/';
  $('#brCatSub').textContent = BR.app.name || '';
  // breadcrumb
  const parts = path.split('/').filter(Boolean);
  let acc = '';
  const crumbs = [`<button class="crumb" data-p="/">${BR.app.name || 'app'}</button>`];
  parts.forEach((p) => { acc += '/' + p; crumbs.push(`<span class="csep">/</span><button class="crumb" data-p="${_aesc(acc)}">${_aesc(p)}</button>`); });
  const head = `<div class="app-bc">
      <button class="textbtn app-back">${CHEV_L}${t('app_back_apps')}</button>
      <span class="app-bc-name">${_aesc(BR.app.name)}</span>
    </div>
    <div class="app-path">${crumbs.join('')}</div>`;

  const entries = BR.app.entries;
  let body;
  if (entries === null) {
    body = skeletonHTML('files');
  } else if (BR.app._err) {
    body = emptyState(BR.app._err);
  } else if (!entries.length) {
    body = emptyState(t('app_dir_empty'));
  } else {
    const sel = BR.app.sel;
    body = '<div class="ilist">' + entries.map((e) => {
      const seld = sel.has(e.path);
      // файл: вся строка — чекбокс (клик выбирает). папка: строка — кнопка (вход), .ck — чекбокс выбора
      const rowA = e.dir
        ? `role="button" tabindex="0" aria-label="${_aesc(e.name + ', ' + t('app_folder'))}"`
        : `role="checkbox" tabindex="0" aria-checked="${seld ? 'true' : 'false'}" aria-label="${_aesc(e.name + ', ' + fmtSize(e.size || 0))}"`;
      const ckA = e.dir
        ? `role="checkbox" tabindex="0" aria-checked="${seld ? 'true' : 'false'}" aria-label="${_aesc(t('select_item') + ': ' + e.name)}"`
        : 'aria-hidden="true"';
      return `
      <div class="irow ${seld ? 'sel' : ''}" data-path="${_aesc(e.path)}" data-dir="${e.dir ? 1 : 0}" ${rowA}>
        <span class="ck" data-pick ${ckA}></span>
        <div class="fic ${e.dir ? 'dir' : ''}" aria-hidden="true">${e.dir ? ICON_FOLDER : ICON_FILE}</div>
        <div class="main"><b>${_aesc(e.name)}</b><span>${e.dir ? t('app_folder') : fmtSize(e.size || 0)}</span></div>
        ${e.dir ? `<span aria-hidden="true">${CHEV}</span>` : ''}
      </div>`;
    }).join('') + '</div>';
  }

  const n = BR.app.sel.size;
  const foot = `<div class="app-foot">
      <button class="btn sm ghost" id="appAdd">${ICON_UP}${t('app_add_files')}</button>
      <div class="app-foot-r">
        <button class="btn sm ghost" id="appExAll">${ICON_DL}${t('app_extract_all')}</button>
        <button class="btn sm" id="appExSel" ${n ? '' : 'disabled'}>${n ? t('app_extract_sel_n', { n }) : t('app_extract_sel0')}</button>
      </div>
    </div>`;

  scroll.innerHTML = head + body + foot;
  $('.app-back') && ($('.app-back').onclick = appExitBrowse);
  $('#appAdd') && ($('#appAdd').onclick = () => appUpload(path));
  scroll.querySelectorAll('.crumb').forEach((c) => c.onclick = () => openAppDir(BR.app.bundle, BR.app.name, c.dataset.p));
  scroll.querySelectorAll('.irow').forEach((row) => {
    const act = (ev) => {
      const p = row.dataset.path;
      if (ev.target.closest('[data-pick]')) { appSelToggle(p); return; }   // чекбокс — выбрать
      if (row.dataset.dir === '1') openAppDir(BR.app.bundle, BR.app.name, p); // папка — войти
      else appSelToggle(p);                                                  // файл — выбрать
    };
    row.onclick = act;
    row.onkeydown = (ev) => {
      if (ev.key !== ' ' && ev.key !== 'Enter') return;
      ev.preventDefault(); act(ev);
    };
  });
  $('#appExAll') && ($('#appExAll').onclick = () => appExtract([path]));
  $('#appExSel') && ($('#appExSel').onclick = () => { if (BR.app.sel.size) appExtract([...BR.app.sel]); });
  if (entries && entries.length) staggerIn();
}

// выбор файла/папки в контейнере без перерисовки (сохраняет фокус для клавиатуры)
function appSelToggle(p) {
  const s = BR.app.sel; const on = !s.has(p);
  if (on) s.add(p); else s.delete(p);
  const esc = window.CSS && CSS.escape ? CSS.escape(p) : p;
  const row = $(`#brScroll .irow[data-path="${esc}"]`);
  if (row) { row.classList.toggle('sel', on); _setChecked(row, on); }
  appUpdateFoot();
}
function appUpdateFoot() {
  const n = BR.app.sel.size; const btn = $('#appExSel');
  if (btn) { btn.disabled = !n; btn.textContent = n ? t('app_extract_sel_n', { n }) : t('app_extract_sel0'); }
}

async function appExtract(paths) {
  const a = api();
  if (!a) { toast(t('extracted_demo1')); return; }
  const r = await a.app_extract_sel(BR.app.bundle, paths, BR.app.scope === 'docs');
  if (r && r.cancelled) return;
  if (r && r.error) { toast(r.error, false); return; }
  if (r && r.started) toast(t('app_exporting'));
}

async function appUpload(path) {
  const a = api();
  if (!a) { toast(t('app_uploading')); return; }   // демо — показать реакцию
  const r = await a.app_upload(BR.app.bundle, path || '/', BR.app.scope === 'docs');
  if (r && r.cancelled) return;
  if (r && r.error) toast(r.error, false);          // старт/итог — через vaultApp* колбэки
}

/* демо-дерево файлов приложения (для предпросмотра без устройства) */
function demoAppTree(bundle, path) {
  const d = (name, p) => ({ name, path: p, dir: true, size: 0 });
  const f = (name, p, size) => ({ name, path: p, dir: false, size });
  const T = {
    '/': [d('Documents', '/Documents'), d('Library', '/Library'), d('tmp', '/tmp'), f('Info.plist', '/Info.plist', 2048)],
    '/Documents': [d('media', '/Documents/media'), f('chat.sqlite', '/Documents/chat.sqlite', 48123904), f('export.json', '/Documents/export.json', 324500), f('settings.plist', '/Documents/settings.plist', 8600)],
    '/Documents/media': [f('IMG_0001.jpg', '/Documents/media/IMG_0001.jpg', 2411724), f('IMG_0002.jpg', '/Documents/media/IMG_0002.jpg', 1988213), f('voice_01.m4a', '/Documents/media/voice_01.m4a', 743210)],
    '/Library': [d('Preferences', '/Library/Preferences'), d('Caches', '/Library/Caches')],
    '/Library/Preferences': [f(bundle + '.plist', '/Library/Preferences/' + bundle + '.plist', 5120)],
    '/Library/Caches': [f('cache.db', '/Library/Caches/cache.db', 10485760)],
    '/tmp': [],
  };
  return T[path || '/'] || [];
}

/* иконки для паролей/приложений */
const ICON_EYE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="2.8" stroke="currentColor" stroke-width="1.7"/></svg>';
const ICON_EYE_OFF = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M4 4l16 16M9.5 9.6A2.8 2.8 0 0 0 12 14.8c.8 0 1.5-.3 2-.9M6.3 6.6C3.9 8.1 2.5 12 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.2-1M10 5.7c.6-.1 1.3-.2 2-.2 6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-2 2.6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
const ICON_COPY = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><rect x="8" y="8" width="11" height="12" rx="2.3" stroke="currentColor" stroke-width="1.7"/><path d="M5 15.5V5.3A1.3 1.3 0 0 1 6.3 4h8.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
const ICON_DL = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" style="margin-right:6px"><path d="M12 4v10m0 0 4-4m-4 4-4-4M5 19h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_UP = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" style="margin-right:6px"><path d="M12 20V9m0 0 4 4m-4-4-4 4M5 5h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_WIFI = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none"><path d="M4 9a13 13 0 0 1 16 0M7 12.5a8 8 0 0 1 10 0M10 16a3.5 3.5 0 0 1 4 0" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="19" r="1.2" fill="currentColor"/></svg>';

/* ===== Мост Android → iPhone ===== */
const AB_CATS = [
  { key: 'photos', icon: 'photos', target: 'phone' },
  { key: 'videos', icon: 'video', target: 'phone' },
  { key: 'music', icon: 'mic', target: 'pc' },
  { key: 'files', icon: 'files', target: 'pc' },
  { key: 'contacts', icon: 'contacts', target: 'vcf' },
];
const AB = { state: 'init', serial: null, dev: null, counts: null,
  sel: new Set(['photos', 'videos']), phase: '', pct: 0, result: null,
  prog: null, noSpace: null, _shown: null };

function openAndroid() {
  $('#androidPanel').classList.remove('hide', 'closing');
  AB.state = 'searching'; AB.result = null; AB.phase = ''; AB.pct = 0;
  abRender();
  abDetect();
}
function closeAndroid() { closePanel($('#androidPanel')); }

async function abDetect() {
  const a = api();
  if (!a) {                       // демо
    AB.serial = 'demo'; AB.dev = { model: 'Pixel 8', android: '15' };
    AB.counts = { photos: 1240, videos: 86, music: 312, files: 54 };
    AB.state = 'ready'; abRender(); return;
  }
  try {
    const av = await a.android_available();
    if (!av || !av.adb) { AB.state = 'adb_missing'; abRender(); return; }
    const r = await a.android_devices();
    const list = (r && r.devices) || [];
    if (!list.length) { AB.state = 'no_dev'; abRender(); return; }
    const d = list.find((x) => x.ready) || list[0];
    if (!d.ready) { AB.state = 'unauth'; abRender(); return; }
    AB.serial = d.serial; AB.dev = d;
    AB.state = 'ready'; abRender();                 // покажем устройство сразу
    const sr = await a.android_scan(d.serial);
    AB.counts = (sr && sr.counts) || null;
    if (AB.state === 'ready') abRender();            // обновим счётчики
  } catch (e) { AB.state = 'no_dev'; abRender(); }
}

function abDeviceLine() {
  if (!AB.dev) return '—';
  const model = AB.dev.model || 'Android';
  return AB.dev.android ? model + ' · Android ' + AB.dev.android : model;
}

function abEmpty(icon, title, hint, retry) {
  return `<div class="ab-state">
    <div class="ab-state-ic">${icon}</div>
    <h4>${title}</h4><p>${hint}</p>
    ${retry ? `<button class="btn sm ghost" id="abRetry">${t('ab_retry')}</button>` : ''}
  </div>`;
}

function abRender() {
  const changed = AB._shown !== AB.state;
  _abRenderBody();
  if (changed) {                       // плавная смена экрана только при смене состояния
    const b = $('#abBody');
    if (b) { b.classList.remove('ab-swap'); void b.offsetWidth; b.classList.add('ab-swap'); }
  }
  AB._shown = AB.state;
  abUpdateBar();
}
function _abRenderBody() {
  $('#abDeviceLine').textContent =
    (AB.state === 'ready' || AB.state === 'busy' || AB.state === 'done')
      ? abDeviceLine() : '—';
  const body = $('#abBody'), bar = $('#abBar2');
  if (bar) bar.classList.toggle('hide', AB.state !== 'ready');

  if (AB.state === 'searching') {
    body.innerHTML = abEmpty(`<span class="cspin big"></span>`, t('ab_searching'), t('ab_connect_hint'), false);
    return;
  }
  if (AB.state === 'adb_missing') {
    body.innerHTML = abEmpty(ICON.android, t('ab_adb_missing'), t('ab_adb_hint'), true);
    abWireRetry(); return;
  }
  if (AB.state === 'no_dev') {
    body.innerHTML = abConnectHTML(t('ab_no_dev'), [t('ab_cs1'), t('ab_cs2')]);
    abWireRetry(); return;
  }
  if (AB.state === 'unauth') {
    body.innerHTML = abConnectHTML(t('ab_unauth'), [t('ab_cs1'), t('ab_cs2')]);
    abWireRetry(); return;
  }
  if (AB.state === 'nospace') {
    const ns = AB.noSpace || {};
    body.innerHTML = abEmpty(ICON.android, t('ab_no_space_t'),
      t('ab_no_space_d', { need: fmtSize(ns.need || 0), free: fmtSize(ns.free || 0) }), true);
    abWireRetry(); return;
  }
  if (AB.state === 'busy') { body.innerHTML = abProgressHTML(); abRenderProg(); return; }
  if (AB.state === 'done') { body.innerHTML = abDoneHTML(); abWireDone(); return; }

  // ready — выбор категорий
  const c = AB.counts || {};
  const rows = AB_CATS.map((cat) => {
    const on = AB.sel.has(cat.key);
    const cnt = cat.key === 'contacts' ? '' :
      (c[cat.key] != null ? t('ab_count', { n: c[cat.key] }) : '');
    const tg = cat.target === 'phone' ? t('ab_to_phone')
      : cat.target === 'vcf' ? t('ab_to_vcf') : t('ab_to_pc');
    const tgcls = cat.target === 'phone' ? 'phone' : 'pc';
    return `<button class="ab-cat ${on ? 'on' : ''}" data-cat="${cat.key}">
      <span class="ab-ck">${on ? CHECK : ''}</span>
      <span class="ab-ic">${ICON[cat.icon]}</span>
      <span class="ab-cmain"><b>${t('ab_cat_' + cat.key)}</b>${cnt ? `<span>${cnt}</span>` : ''}</span>
      <span class="ab-target ${tgcls}">${tg}</span>
    </button>`;
  }).join('');
  const toPc = ['music', 'files', 'contacts'].some((k) => AB.sel.has(k));
  const destNote = toPc
    ? `<div class="ab-note soft">${ICON.files}<span>${t('ab_dest_note')}</span></div>` : '';
  body.innerHTML = `
    <div class="ab-pick">${t('ab_pick')}</div>
    <div class="ab-cats">${rows}</div>
    ${destNote}
    <div class="ab-note">${ICON_INFO}<span>${t('ab_note')}</span></div>`;
  body.querySelectorAll('[data-cat]').forEach((b) => b.onclick = () => abToggle(b.dataset.cat));
}

function abWireRetry() {
  const r = $('#abRetry');
  if (r) r.onclick = () => { AB.state = 'searching'; abRender(); abDetect(); };
}

function abToggle(key) {
  if (AB.sel.has(key)) AB.sel.delete(key); else AB.sel.add(key);
  const on = AB.sel.has(key);
  // music/files/contacts влияют на заметку о папке — перерисуем список целиком
  const affectsNote = key === 'music' || key === 'files' || key === 'contacts';
  const esc = window.CSS && CSS.escape ? CSS.escape(key) : key;
  const btn = $('#abBody') && $('#abBody').querySelector(`[data-cat="${esc}"]`);
  if (btn && !affectsNote) {            // лёгкий путь: только нажатая строка + «подпрыгивание»
    btn.classList.toggle('on', on);
    const ck = btn.querySelector('.ab-ck');
    if (ck) {
      ck.innerHTML = on ? CHECK : '';
      if (on) { ck.classList.remove('pop'); void ck.offsetWidth; ck.classList.add('pop'); }
    }
  } else {
    _abRenderBody();
  }
  abUpdateBar();
}

function abConnectHTML(title, steps) {
  return `<div class="ab-connect">
    <div class="connect-scene ab-cscene">
      <svg viewBox="0 0 320 120" width="100%" height="116" preserveAspectRatio="xMidYMid meet" fill="none">
        <g class="radar" transform="translate(58 60)">
          <circle class="r r1" r="30"/><circle class="r r2" r="30"/><circle class="r r3" r="30"/>
        </g>
        <g transform="translate(40 34)">
          <rect x="0" y="0" width="36" height="66" rx="8" fill="#f3f4f6" stroke="#8bc34a" stroke-width="2"/>
          <rect x="3" y="3" width="30" height="60" rx="5.5" fill="url(#abscr)"/>
          <path d="M11 24a7 7 0 0 1 14 0Z" fill="#8bc34a"/>
          <circle cx="15" cy="21" r=".8" fill="#fff"/><circle cx="21" cy="21" r=".8" fill="#fff"/>
          <rect x="13" y="30" width="10" height="20" rx="2" fill="#8bc34a" opacity=".8"/>
        </g>
        <path class="cable-base" d="M78 70 C 140 70, 150 60, 210 60" stroke="var(--track)" stroke-width="4" stroke-linecap="round"/>
        <path class="cable-flow" d="M78 70 C 140 70, 150 60, 210 60" stroke="var(--green)" stroke-width="4" stroke-linecap="round"/>
        <rect class="plug" x="66" y="66" width="10" height="8" rx="2" fill="var(--green)"/>
        <g transform="translate(214 30)">
          <rect x="0" y="0" width="70" height="46" rx="6" fill="#e9eaee" stroke="#d2d4da" stroke-width="2"/>
          <rect x="5" y="5" width="60" height="36" rx="3" fill="url(#abscr)"/>
          <path d="M-6 52 h82 l-6 6 h-70 z" fill="#dcdee4"/>
        </g>
        <defs><linearGradient id="abscr" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#3a3f4a"/><stop offset="1" stop-color="#23262e"/></linearGradient></defs>
      </svg>
    </div>
    <div class="ab-connect-text">
      <h4>${title}</h4>
      <ol class="connect-steps">${steps.map((s, i) =>
        `<li><span class="num">${i + 1}</span><span>${s}</span></li>`).join('')}</ol>
      <div class="connect-wait"><span class="cspin"></span><span>${t('ab_searching')}</span></div>
      <button class="btn sm ghost" id="abRetry" style="margin-top:14px">${t('ab_retry')}</button>
    </div>
  </div>`;
}

function abProgressHTML() {
  const label = t('ab_ph_' + (AB.phase || 'pull_media')) || t('ab_ph_pull_media');
  return `<div class="ab-prog">
    <div class="ab-prog-h"><span id="abPhase">${label}</span><b id="abPct">${Math.round(AB.pct)}%</b></div>
    <div class="progline"><i id="abProgBar" style="width:${AB.pct}%"></i></div>
    <div class="ab-prog-row"><span id="abProgSpeed"></span><span id="abProgSize"></span></div>
    <div class="ab-prog-row sub"><span id="abProgLeft"></span><span id="abProgEta"></span></div>
    <div class="ab-prog-file"><span class="cspin"></span><span id="abProgFile"></span></div>
  </div>`;
}

function abRenderProg() {
  const p = AB.prog;
  const b = $('#abProgBar'), pc = $('#abPct');
  if (b) b.style.width = AB.pct + '%';
  if (pc) pc.textContent = Math.round(AB.pct) + '%';
  if (!p) return;
  const sp = $('#abProgSpeed');
  if (sp) sp.textContent = p.speed > 0 ? t('speed') + ': ' + fmtSize(p.speed) + '/s' : '';
  const sz = $('#abProgSize');
  if (sz) sz.textContent = p.total > 0 ? fmtSize(p.done) + ' ' + t('of') + ' ' + fmtSize(p.total) : '';
  const left = $('#abProgLeft');
  if (left) left.textContent = t('left_label') + ': ' + Math.max(0, 100 - Math.round(AB.pct)) + '%';
  const eta = $('#abProgEta');
  if (eta) {
    let ms = NaN;
    if (p.total > 0 && p.speed > 0 && p.done < p.total) ms = (p.total - p.done) / p.speed * 1000;
    const elapsed = Date.now() - (p.t0 || Date.now());
    if (AB.pct >= 100) eta.textContent = '';
    else if (!(isFinite(ms) && ms > 0) || elapsed < 2000) eta.textContent = t('eta_calc');
    else eta.textContent = '≈ ' + etaFmt(ms);
  }
  const f = $('#abProgFile');
  if (f) f.textContent = p.file || '';
}

function abDoneHTML() {
  const r = AB.result || {};
  const esc = (s) => (s || '').replace(/[&<>"]/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const lines = [];
  if (r.phone) lines.push(`<li class="ok">${CHECK}<span>${t('ab_done_phone', { n: r.phone })}</span></li>`);
  if (r.skipped) lines.push(`<li class="muted"><span class="dotli"></span><span>${t('ab_skipped', { n: r.skipped })}</span></li>`);
  if (r.folder_n) lines.push(`<li class="ok">${CHECK}<span>${t('ab_done_folder', { n: r.folder_n })}</span></li>`);
  if (r.contacts) lines.push(`<li class="ok">${CHECK}<span>${t('ab_done_contacts', { n: r.contacts })}</span></li>`);
  const hints = [];
  if (r.phone) hints.push(t('ab_hint_photos'));
  if (r.contacts) hints.push(t('ab_hint_vcf'));
  const hasFolder = r.folder && (r.folder_n || r.contacts);
  const pathLine = hasFolder ? `<div class="ab-path">${esc(r.folder)}</div>` : '';
  const openBtn = hasFolder ? `<button class="btn sm" id="abOpenFolder">${t('ab_open_folder')}</button>` : '';
  return `<div class="ab-state">
    <div class="ab-state-ic done">${CHECK_BIG}</div>
    <h4>${t('ab_done')}</h4>
    <ul class="ab-done-list">${lines.join('') || '<li>—</li>'}</ul>
    ${hints.map((h) => `<p class="ab-hint">${h}</p>`).join('')}
    ${pathLine}
    <div class="ab-done-actions">${openBtn}<button class="btn sm ghost" id="abRetry">${t('ab_retry')}</button></div>
  </div>`;
}

function abWireDone() {
  abWireRetry();
  const o = $('#abOpenFolder');
  if (o) o.onclick = () => {
    const a = api(); const r = AB.result || {};
    if (a && r.folder) a.open_folder(r.folder);
  };
}

function abUpdateBar() {
  const btn = $('#abStart'), info = $('#abInfo');
  if (!btn) return;
  if (AB.state === 'busy') {
    btn.textContent = t('ab_cancel'); btn.classList.add('danger'); btn.disabled = false;
    if (info) info.textContent = '';
    return;
  }
  btn.classList.remove('danger');
  const n = AB.sel.size;
  btn.disabled = !(AB.state === 'ready' && n);
  btn.textContent = t('ab_start');
  if (info) info.textContent = n ? '' : (AB.state === 'ready' ? t('ab_nothing') : '');
}

async function abStartOrCancel() {
  const a = api();
  if (AB.state === 'busy') { if (a) a.android_cancel(); return; }
  const cats = [...AB.sel];
  if (!cats.length) return;
  if (!a) {                        // демо-прогон с фазами и байтами
    const TB = 1800 * 1024 * 1024;   // ~1.8 ГБ
    const files = ['IMG_4821.HEIC', 'IMG_4822.HEIC', 'VID_0012.MOV', 'IMG_4830.HEIC', 'IMG_4850.HEIC'];
    const hasMedia = cats.includes('photos') || cats.includes('videos');
    AB.state = 'busy'; AB.phase = 'pull_media'; AB.pct = 0;
    AB.prog = { t0: Date.now(), done: 0, total: TB, speed: 0, file: files[0] };
    abRender();
    let phase = 'pull_media', p = 0, fi = 0;
    const iv = setInterval(() => {
      p += 5; AB.pct = Math.min(100, p);
      AB.prog.done = Math.min(TB, TB * p / 100);
      AB.prog.speed = 52 * 1024 * 1024; AB.prog.file = files[(fi++) % files.length];
      abRenderProg();
      if (p >= 100) {
        if (phase === 'pull_media' && hasMedia) {
          phase = 'push'; p = 0; AB.phase = 'push'; AB.pct = 0;
          AB.prog = { t0: Date.now(), done: 0, total: TB, speed: 0, file: files[0] };
          const ph = $('#abPhase'); if (ph) ph.textContent = t('ab_ph_push'); abRenderProg();
        } else {
          clearInterval(iv); AB.prog = null;
          AB.result = { phone: hasMedia ? 1326 : 0, skipped: hasMedia ? 14 : 0,
            folder_n: cats.includes('files') || cats.includes('music') ? 366 : 0,
            folder: '/Users/maria/iPhoneBackups/AndroidImport',
            contacts: cats.includes('contacts') ? 248 : 0 };
          AB.state = 'done'; abRender();
        }
      }
    }, 160);
    return;
  }
  const r = await a.android_bridge(AB.serial, cats);
  if (r && r.cancelled) return;
  if (r && r.error) {
    const msg = ({ no_iphone: t('ab_need_iphone'), adb_missing: t('ab_adb_hint'),
      nothing: t('ab_nothing') })[r.error] || r.error;
    toast(msg, false); return;
  }
  if (r && r.started) { AB.state = 'busy'; AB.phase = 'pull_media'; AB.pct = 0; abRender(); abUpdateBar(); }
}

/* push-колбэки моста (из Python) */
window.vaultAbStart = () => {
  AB.state = 'busy'; AB.phase = 'pull_media'; AB.pct = 0;
  AB.prog = { t0: Date.now(), done: 0, total: 0, speed: 0, file: '' };
  abRender();
};
window.vaultAbPhase = (name) => {
  AB.phase = name || 'pull_media'; AB.pct = 0;
  AB.prog = { t0: Date.now(), done: 0, total: 0, speed: 0, file: '' };
  const ph = $('#abPhase'); if (ph) ph.textContent = t('ab_ph_' + AB.phase) || '';
  abRenderProg();
};
window.vaultAbProgress = (pct, meta) => {
  AB.pct = Math.max(0, Math.min(100, pct || 0));
  meta = meta || {};
  if (!AB.prog) AB.prog = { t0: Date.now(), done: 0, total: 0, speed: 0, file: '' };
  AB.prog.done = meta.done || 0;
  AB.prog.total = meta.total || 0;
  if (meta.speed != null) {
    AB.prog.speed = AB.prog.speed > 0 ? AB.prog.speed * 0.6 + meta.speed * 0.4 : meta.speed;
  }
  AB.prog.file = meta.file || '';
  abRenderProg();
};
window.vaultAbDone = (ok, summary) => {
  AB.prog = null;
  if (ok) { AB.result = summary || {}; AB.state = 'done'; }
  else if (summary && typeof summary === 'object' && summary.error === 'no_space') {
    AB.noSpace = { need: summary.need, free: summary.free };
    AB.state = 'nospace';
  } else {
    if (summary === 'cancelled') toast(t('ab_cancelled'), false);
    else toast((typeof summary === 'string' ? summary : '') || t('extract_fail'), false);
    AB.state = 'ready';
  }
  abRender();
};

/* ===== Импорт фото/видео с компьютера на iPhone ===== */
async function startImport() {
  const a = api();
  if (!a) { toast(t('imp_progress')); return; }   // демо-режим
  const r = await a.import_media();
  if (!r || r.cancelled) return;
  if (r.error === 'no_iphone') { toast(t('imp_no_iphone'), false); return; }
  if (r.error) { toast(t('imp_err'), false); return; }
  // прогресс и итог придут через vaultImp* колбэки
}
window.vaultImpStart = () => {
  showProgress(true);
  _annBucket = -1;
  $('#progTitle').textContent = t('imp_progress');
  setProgress(0);
  $('#progSpeed').textContent = '';
  $('#progSize').textContent = '';
  $('#progLeft').textContent = '';
  $('#progEta').textContent = '';
  const c = $('#btnCancel'); if (c) c.style.display = 'none';   // у импорта нет отмены
};
window.vaultImpProgress = (pct, meta) => {
  meta = meta || {};
  setProgress(Math.round(pct || 0), meta.speed, meta.done, meta.total);
};
window.vaultImpDone = (ok, summary) => {
  summary = summary || {};
  showProgress(false);
  const c = $('#btnCancel'); if (c) c.style.display = '';
  if (ok) toast(t('imp_done', { n: summary.n || 0 }), true);
  else if (summary.error === 'no_media') toast(t('imp_none'), false);
  else if (summary.error === 'encrypted') toast(t('imp_encrypted'), false);
  else toast(t('imp_err'), false);
  refresh();
};

async function startTransfer() {
  const a = api();
  if (!a) { toast(t('imp_progress')); return; }   // демо-режим
  const r = await a.transfer_media();
  if (!r || r.cancelled) return;
  if (r.error === 'no_iphone') { toast(t('imp_no_iphone'), false); return; }
  if (r.error === 'no_backup') { toast(t('tr_no_backup'), false); return; }
  if (r.error) { toast(t('imp_err'), false); return; }
  // прогресс и итог придут через vaultImp* колбэки (как у импорта)
}

const ICON_INFO = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" style="flex:none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.7"/><path d="M12 11v5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="7.8" r="1" fill="currentColor"/></svg>';
const CHECK_BIG = '<svg width="30" height="30" viewBox="0 0 24 24" fill="none"><path d="M5 12.5l4.3 4.3L19 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_TRASH = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M4 7h16M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7m2 0v12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V7m3 4v6m4-6v6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/* --- превью --- */
function pvOpen(html) { $('#pvBox').innerHTML = html; $('#preview').classList.remove('hide'); }
function pvClose() { $('#preview').classList.add('hide'); }
function extractOne(cat, id) { pvClose(); const a = api();
  if (a) a.extract_items(BR.path, cat, [id]).then((r) => {
    if (r && r.cancelled) return;
    if (r && r.n != null) toast(t('extracted', { n: r.n, dest: r.dest })); else toast((r && r.error) || t('err'), false);
  }); else toast(t('extracted_demo1')); }

function openPhoto(it) {
  if (!it) return;
  pvOpen(`
    <div class="pv-img ${it.scene}">${it.video ? '<div class="vid">' + PLAY + '</div>' : ''}</div>
    <div class="pv-b"><h3>${it.name}</h3>
      <div class="meta">${it.month ? monthYear(it.year, it.month) : t('no_date')} · ${mbLabel(it.size)}${it.video ? ' · ' + t('video_word') + ' ' + it.dur : ''}</div></div>
    <div class="pv-foot">
      <button class="btn ghost" data-close>${t('close')}</button>
      <button class="btn" data-one>${t('pv_file')}</button>
    </div>`);
  pvWire('photos', it.id);
}

function openNote(n) {
  if (!n) return;
  pvOpen(`
    <div class="pv-b"><h3>${n.title}</h3><div class="meta">${t('note_label')} · ${itemDate(n)}</div>
      <div class="note-txt">${n.text}</div></div>
    <div class="pv-foot">
      <button class="btn ghost" data-close>${t('close')}</button>
      <button class="btn" data-one>${t('pv_txt')}</button>
    </div>`);
  pvWire('notes', n.id);
}

function openContact(c) {
  if (!c) return;
  const field = (k, v) => v ? `<div class="pv-field"><div class="k">${k}</div><div class="v">${v}</div></div>` : '';
  pvOpen(`
    <div class="pv-b" style="padding-top:24px">
      <div class="pv-avatar" style="background:${avColor(c.name)}">${initials(c.name)}</div>
      <h3>${c.name}</h3>${c.org ? `<div class="meta">${c.org}</div>` : ''}
      ${field(t('phone'), c.phone)}${field(t('email'), c.email)}
    </div>
    <div class="pv-foot">
      <button class="btn ghost" data-close>${t('close')}</button>
      <button class="btn" data-one>${t('pv_vcf')}</button>
    </div>`);
  pvWire('contacts', c.id);
}

function openEvent(e) {
  if (!e) return;
  pvOpen(`
    <div class="pv-b" style="padding-top:22px"><h3>${e.title}</h3>
      <div class="meta">${e.day} ${e.month ? mon().short[e.month - 1] : e.mon} · ${e.allday ? t('all_day') : e.time}</div>
      ${e.loc ? `<div class="pv-field"><div class="k">${t('place_field')}</div><div class="v">${e.loc}</div></div>` : ''}</div>
    <div class="pv-foot">
      <button class="btn ghost" data-close>${t('close')}</button>
      <button class="btn" data-one>${t('pv_csv')}</button>
    </div>`);
  pvWire('calendar', e.id);
}

function openMessage(m) {
  if (!m) return;
  pvOpen(`
    <div class="pv-b" style="padding-top:22px"><h3>${m.name}</h3>
      <div class="meta">${t('msg_count', { n: m.count })} · ${t('msg_last')} ${itemDate(m)}</div>
      <div class="note-txt">${m.text}</div></div>
    <div class="pv-foot">
      <button class="btn ghost" data-close>${t('close')}</button>
      <button class="btn" data-one>${t('pv_conv')}</button>
    </div>`);
  pvWire('messages', m.id);
}

function openVoiceMemo(v) {
  if (!v) return;
  pvOpen(`
    <div class="pv-b" style="padding-top:22px">
      <div class="pv-avatar" style="background:#7c5cff">${ICON.mic}</div>
      <h3>${v.name}</h3><div class="meta">${v.dur ? v.dur + ' · ' : ''}${mbLabel(v.size)} · ${itemDate(v)}</div></div>
    <div class="pv-foot">
      <button class="btn ghost" data-close>${t('close')}</button>
      <button class="btn" data-one>${t('pv_m4a')}</button>
    </div>`);
  pvWire('voicememos', v.id);
}

function openFile(f) {
  if (!f) return;
  pvOpen(`
    <div class="pv-b" style="padding-top:22px"><h3 style="word-break:break-all">${f.name}</h3>
      <div class="meta">${f.app} · ${mbLabel(f.size)}</div>
      <div class="pv-field"><div class="k">${t('path_field')}</div><div class="v" style="word-break:break-all">${f.path}</div></div></div>
    <div class="pv-foot">
      <button class="btn ghost" data-close>${t('close')}</button>
      <button class="btn" data-one>${t('pv_file')}</button>
    </div>`);
  pvWire('files', f.id);
}

function pvWire(cat, id) {
  $('#pvBox').querySelector('[data-close]').onclick = pvClose;
  const one = $('#pvBox').querySelector('[data-one]');
  if (one) one.onclick = () => extractOne(cat, id);
}

/* ===== Проверка обновлений ===== */
let UPD = null;
let APP_VER = '1.2.3';  // запасное значение для демо/браузера; реальная версия приходит из app_version(). Обновлять вместе с __version__.
function setAboutVer() {
  const el = $('#aboutVer');
  if (el) el.textContent = t('about_ver', { v: APP_VER });
}
async function loadVersion() {
  const a = api();
  if (!a || !a.app_version) { setAboutVer(); return; }
  try { const r = await a.app_version(); if (r && r.version) APP_VER = r.version; } catch (e) { /* ignore */ }
  setAboutVer();
}
// Ручная проверка из «О программе»
async function manualCheck() {
  const btn = $('#btnCheckUpd');
  if (btn) { btn.disabled = true; btn.textContent = t('upd_checking'); }
  let info = null;
  try { const a = api(); if (a && a.check_update) info = await a.check_update(); } catch (e) { /* ignore */ }
  if (btn) { btn.disabled = false; btn.textContent = t('check_upd'); }
  if (info && info.update) { showUpdate(info); toast(t('upd_title')); }
  else toast(t('upd_none'));
}
async function checkUpdates() {
  const a = api();
  if (!a || !a.check_update) return;
  let info;
  try { info = await a.check_update(); } catch (e) { return; }
  if (!info || !info.update) return;
  let skip = '';
  try { skip = localStorage.getItem('vault_skip_ver') || ''; } catch (e) { /* ignore */ }
  if (skip && skip === info.version) return;   // эту версию уже отложили
  showUpdate(info);
}
function showUpdate(info) {
  UPD = info;
  const bar = $('#updateBar');
  if (!bar) return;
  const v = $('#ubVer');
  if (v) v.textContent = info.version ? t('upd_new', { v: info.version }) : '';
  bar.classList.remove('hide');
}
function hideUpdate(remember) {
  const bar = $('#updateBar');
  if (bar) bar.classList.add('hide');
  if (remember && UPD && UPD.version) {
    try { localStorage.setItem('vault_skip_ver', UPD.version); } catch (e) { /* ignore */ }
  }
}

let UPD_DL = false;
async function startUpdateDownload() {
  const a = api();
  if (!a || !UPD || UPD_DL) return;
  if (!a.download_update) {           // старый бэкенд — открыть страницу релиза
    if (UPD.url) a.open_url(UPD.url);
    return;
  }
  UPD_DL = true;
  let r = null;
  try { r = await a.download_update(); } catch (e) { UPD_DL = false; }
  if (r && r.error) {                 // нет сборки под эту ОС — открыть страницу
    UPD_DL = false;
    const link = r.url || UPD.url;
    if (link) a.open_url(link);
    toast(t('upd_dl_fail'), false);
  }
  // ход и итог придут через vaultUpd* колбэки
}

/* --- backend calls (pywebview) with demo fallback --- */
async function refresh() {
  const a = api();
  if (!a) return demo();
  try {
    try { const caps = await a.capabilities(); if (caps) CAPS = caps; } catch (e) { /* ignore */ }
    const cfg = await a.get_config();
    if (cfg) {
      if (cfg.dest) $('#destPath').textContent = cfg.dest;
      if (cfg.encryption) { $('#encToggle').checked = true; $('#pwRow').classList.remove('hide'); }
    }
    STATE.demo = false;
    const dev = await a.get_device();
    if (dev && dev.error === 'no_tools') { showToolsMissing(dev); return; }
    hideToolsMissing();
    setStatus(!!dev);
    setConnected(!!dev);
    if (dev) {
      STATE.hasDevice = true;
      $('#deviceName').textContent = dev.name;
      $('#deviceSub').textContent = dev.model + ' · iOS ' + dev.ios;
      if (dev.used && dev.capacity) {
        STATE.deviceStorage = { used: dev.used, capacity: dev.capacity };
        $('#storageText').innerHTML = t('storage_used', { u: `<b>${fmtSize(dev.used)}</b>`, t: fmtSize(dev.capacity) });
        const _p = Math.min(100, Math.round(dev.used / dev.capacity * 100));
        $('#storageBar').style.width = _p + '%';
        const _sp = $('#storagePct'); if (_sp) _sp.textContent = _p + '%';
      }
    } else {
      STATE.hasDevice = false; STATE.deviceStorage = null;
      $('#deviceName').textContent = t('device_not_found');
      $('#deviceSub').textContent = t('connect_cable');
    }
    const b = await a.list_backups();
    renderBackups(b || []);
  } catch (e) {
    toast(t('err'), false);
  }
}

/* ---- Экран «нет утилит libimobiledevice» ---- */
let NT_OS = 'darwin';
const NT_CMD = {
  darwin: 'brew install libimobiledevice',
  win32: 'scoop install libimobiledevice',
  linux: 'sudo apt install libimobiledevice-utils',
};
function ntRenderOs() {
  $('#ntOs').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.os === NT_OS));
  $('#ntCmd').textContent = NT_CMD[NT_OS];
}
function showToolsMissing(info) {
  NT_OS = (info && NT_CMD[info.os]) ? info.os : 'darwin';
  document.body.classList.add('no-tools');
  $('#noTools').classList.remove('hide');
  ntRenderOs();
  const miss = (info && info.missing) || [];
  $('#ntMiss').textContent = miss.length ? t('nt_missing') + ' ' + miss.join(', ') : '';
  setStatus(false); setConnected(false);
}
function hideToolsMissing() {
  if (!document.body.classList.contains('no-tools')) return;
  document.body.classList.remove('no-tools');
  $('#noTools').classList.add('hide');
}

async function startBackup() {
  const a = api(); if (!a) return;
  const enc = $('#encToggle').checked;
  const pw = enc ? $('#pwInput').value : '';
  const pw2 = enc ? $('#pwConfirm').value : '';
  if (enc) {
    if (!pw) { $('#pwInput').focus(); toast(t('pw_required'), false); return; }
    if (pw !== pw2) {
      $('#pwConfirm').closest('.field').classList.add('mismatch');
      $('#pwConfirm').focus();
      toast(t('pw_mismatch'), false);
      return;
    }
  }
  try {
    const sp = await a.check_space();
    if (sp && sp.ok === false &&
        !confirm(t('space_warn', { need: fmtSize(sp.need || 0), free: fmtSize(sp.free || 0) }))) return;
  } catch (e) { /* не смогли проверить место — не мешаем */ }
  a.start_backup(enc, pw);
}

// Подтверждение необратимого восстановления: нужно ввести имя устройства.
function confirmRestore(b) {
  return new Promise((resolve) => {
    const name = ($('.device-meta .name') && $('.device-meta .name').textContent || '').trim();
    const need = name || 'RESTORE';
    const ov = document.createElement('div');
    ov.className = 'overlay';
    ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="rmTitle">
        <div class="sheet-h"><h3 id="rmTitle">${_aesc(t('restore_title'))}</h3>
          <p>${_aesc(t('restore_confirm', { date: b.date }))}</p></div>
        <div class="sheet-b">
          <label class="rm-lab" for="rmName">${_aesc(t('restore_type'))} <b>${_aesc(need)}</b></label>
          <div class="field"><input id="rmName" type="text" autocomplete="off" spellcheck="false" placeholder="${_aesc(need)}"></div>
          ${b.encrypted ? `<div class="field"><input id="rmPw" type="password" autocomplete="off" placeholder="${_aesc(t('restore_pw'))}"></div>` : ''}
        </div>
        <div class="modal-actions">
          <button class="btn sm ghost" id="rmCancel">${_aesc(t('cancel'))}</button>
          <button class="btn sm danger" id="rmGo" disabled>${_aesc(t('restore_do'))}</button>
        </div></div>`;
    document.body.appendChild(ov);
    const nameI = ov.querySelector('#rmName'), pwI = ov.querySelector('#rmPw'), go = ov.querySelector('#rmGo');
    const valid = () => need.toLowerCase() === (nameI.value || '').trim().toLowerCase() && (!b.encrypted || (pwI.value || '').length > 0);
    const sync = () => { go.disabled = !valid(); };
    nameI.addEventListener('input', sync); if (pwI) pwI.addEventListener('input', sync);
    const close = (res) => { document.removeEventListener('keydown', onKey); ov.remove(); resolve(res); };
    const onKey = (e) => { if (e.key === 'Escape') close(null); else if (e.key === 'Enter' && valid()) close({ pw: b.encrypted ? pwI.value : '' }); };
    document.addEventListener('keydown', onKey);
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(null); });
    ov.querySelector('#rmCancel').onclick = () => close(null);
    go.onclick = () => { if (valid()) close({ pw: b.encrypted ? pwI.value : '' }); };
    setTimeout(() => nameI.focus(), 30);
  });
}
async function doRestore(b) {
  const a = api(); if (!a || !b) return;
  const res = await confirmRestore(b);
  if (!res) return;
  a.restore(b.path, res.pw);
}

async function chooseDir() {
  const a = api(); if (!a) return;
  try {
    const d = await a.choose_dir();
    if (d) $('#destPath').textContent = d;
  } catch (e) { toast(t('err'), false); }
}

function wire() {
  $('#encToggle').addEventListener('change', (e) => {
    $('#pwRow').classList.toggle('hide', !e.target.checked);
    if (e.target.checked) $('#pwInput').focus();
  });
  const pwEye = $('#pwEye');
  if (pwEye) pwEye.onclick = () => {
    const inp = $('#pwInput'), cf = $('#pwConfirm');
    const show = inp.type === 'password';
    inp.type = cf.type = show ? 'text' : 'password';
    pwEye.classList.toggle('on', show);
  };
  const pwMeter = $('#pwMeter');
  if (pwMeter) $('#pwInput').addEventListener('input', () => {
    const v = $('#pwInput').value;
    let s = 0;
    if (v.length >= 6) s = 1;
    if (v.length >= 10 && /\d/.test(v) && /[^\d]/.test(v)) s = 2;
    if (v.length >= 12 && /\d/.test(v) && /[^\w]/.test(v)) s = 3;
    pwMeter.className = 'pw-meter' + (v ? ' s' + Math.max(s, 1) : '');
    $('#pwConfirm').closest('.field').classList.remove('mismatch');
  });
  $('#pwConfirm') && $('#pwConfirm').addEventListener('input', () => {
    $('#pwConfirm').closest('.field').classList.remove('mismatch');
  });
  $('#ntOs') && $('#ntOs').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-os]'); if (!btn) return;
    NT_OS = btn.dataset.os; ntRenderOs();
  });
  $('#ntCopy') && ($('#ntCopy').onclick = async () => {
    try { await navigator.clipboard.writeText($('#ntCmd').textContent); toast(t('pw_copied')); } catch (e) { /* ignore */ }
  });
  $('#ntRetry') && ($('#ntRetry').onclick = () => refresh());
  $('#ntHelp') && ($('#ntHelp').onclick = () => { const a = api(); if (a && a.open_url) a.open_url('https://github.com/mr1garik/vault#readme'); });
  $('#btnBackup') && ($('#btnBackup').onclick = startBackup);
  $('#btnCancel') && ($('#btnCancel').onclick = (e) => { CANCELLING = true; if (e.currentTarget) e.currentTarget.disabled = true; const a = api(); if (a) a.cancel(); });
  $('#btnChooseDir') && ($('#btnChooseDir').onclick = chooseDir);
  $('#btnRestore') && ($('#btnRestore').onclick = () => doRestore(STATE.backups[0]));
  $('#btnView') && ($('#btnView').onclick = () => openBrowse(STATE.backups[0]));
  $('#btnAndroid') && ($('#btnAndroid').onclick = openAndroid);
  $('#btnImport') && ($('#btnImport').onclick = startImport);
  $('#btnTransfer') && ($('#btnTransfer').onclick = startTransfer);
  $('#abBack') && ($('#abBack').onclick = closeAndroid);
  $('#abStart') && ($('#abStart').onclick = abStartOrCancel);
  $('#ubGet') && ($('#ubGet').onclick = startUpdateDownload);
  $('#ubLater') && ($('#ubLater').onclick = () => hideUpdate(true));
  $('#btnCheckUpd') && ($('#btnCheckUpd').onclick = manualCheck);
  // browser controls
  $('#brBack') && ($('#brBack').onclick = closeBrowse);
  $('#brAll') && ($('#brAll').onclick = toggleAll);
  // клавиатура: Space/Enter по чекбоксу выбирает элемент копии
  $('#brScroll') && $('#brScroll').addEventListener('keydown', (e) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    const ck = e.target.closest('[role="checkbox"]');
    if (!ck) return;
    e.preventDefault();
    const row = ck.closest('[data-id]') || ck;
    if (row.dataset && row.dataset.id) toggleSel(BR.cat, row.dataset.id);
  });
  $('#brAll') && $('#brAll').addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggleAll(); }
  });
  $('#brExtract') && ($('#brExtract').onclick = extractSelected);
  $('#brSearch') && ($('#brSearch').oninput = (e) => { BR.q = e.target.value; renderMain(); updateBar(); });
  $('#preview').addEventListener('click', (e) => { if (e.target.id === 'preview') pvClose(); });
  document.querySelectorAll('#langSw [data-lang]').forEach((b) => {
    b.onclick = () => setLang(b.dataset.lang);
  });
  $('#themeBtn') && ($('#themeBtn').onclick = toggleTheme);
  document.addEventListener('click', () => { const m = $('#brPlaceMenu'); if (m) m.classList.add('hide'); });
  // Esc закрывает верхний слой: превью → меню места → панель моста → браузер копии
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const pv = $('#preview'); if (pv && !pv.classList.contains('hide')) { pvClose(); return; }
    const pm = $('#brPlaceMenu'); if (pm && !pm.classList.contains('hide')) { pm.classList.add('hide'); return; }
    const ap = $('#androidPanel'); if (ap && !ap.classList.contains('hide')) { closeAndroid(); return; }
    const br = $('#browse'); if (br && !br.classList.contains('hide')) { closeBrowse(); return; }
  });
}

/* --- push callbacks invoked from Python via evaluate_js --- */
let PROG = null;

function etaFmt(ms) {
  let s = Math.max(1, Math.round(ms / 1000));
  if (s < 90) return s + ' ' + t('u_sec');
  let m = Math.round(s / 60);
  if (m < 90) return m + ' ' + t('u_min');
  let h = Math.floor(m / 60), mm = m % 60;
  return h + ' ' + t('u_hr') + (mm ? ' ' + mm + ' ' + t('u_min') : '');
}

function renderEta() {
  if (!PROG) return;
  const pct = PROG.lastPct;
  const left = Math.max(0, Math.min(100, 100 - pct));
  const lEl = $('#progLeft'), eEl = $('#progEta');
  if (lEl) lEl.textContent = t('left_label') + ': ' + left + '%';
  if (!eEl) return;
  if (PROG.reconnect) { eEl.textContent = ''; return; }   // во время обрыва ETA не показываем
  let etaMs = NaN;
  if (PROG.total > 0 && PROG.speedEwma > 0 && PROG.done > 0 && PROG.done < PROG.total)
    etaMs = (PROG.total - PROG.done) / PROG.speedEwma * 1000;
  if (!(isFinite(etaMs) && etaMs > 0) && PROG.rateEwma > 0 && pct > 0 && pct < 100)
    etaMs = (100 - pct) / PROG.rateEwma;
  const elapsed = Date.now() - PROG.t0;
  if (pct >= 100) eEl.textContent = '';
  else if (!(isFinite(etaMs) && etaMs > 0) || elapsed < 2500) eEl.textContent = t('eta_calc');
  else eEl.textContent = '≈ ' + etaFmt(etaMs);
}

window.vaultStart = (mode) => {
  showProgress(true);
  const title = mode === 'restore' ? t('prog_restore') : t('prog_copy');
  $('#progTitle').textContent = title;
  const box = $('#progBox'); if (box) box.classList.remove('reconnecting', 'done', 'failed', 'cancelled');
  CANCELLING = false; const cb = $('#btnCancel'); if (cb) cb.disabled = false;
  const now = Date.now();
  PROG = { t0: now, aT: now, aPct: 0, lastPct: 0, rateEwma: 0, speedEwma: 0,
           done: 0, total: 0, reconnect: false, title: title };
  setProgress(0, null, 0, 0);
  renderEta();
};
window.vaultProgress = (pct) => {
  $('#progBar').style.width = pct + '%';
  $('#progPct').textContent = pct + '%';
  if (PROG) {
    if (PROG.reconnect) {                 // пришёл прогресс → связь восстановлена
      PROG.reconnect = false;
      const box = $('#progBox'); if (box) box.classList.remove('reconnecting');
      $('#progTitle').textContent = PROG.title || t('prog_copy');
    }
    PROG.lastPct = pct;
    const now = Date.now();
    if (now - PROG.aT >= 800) {
      const dp = pct - PROG.aPct, dt = now - PROG.aT;
      if (dp > 0) {
        const inst = dp / dt;                               // % за мс
        PROG.rateEwma = PROG.rateEwma > 0 ? PROG.rateEwma * 0.65 + inst * 0.35 : inst;
      }
      PROG.aT = now; PROG.aPct = pct;
    }
    renderEta();
  }
};
window.vaultSpeed = (speed, done, total) => {
  if (speed != null) $('#progSpeed').textContent = t('speed') + ': ' + fmtSize(speed) + '/s';
  if (total) $('#progSize').textContent = fmtSize(done) + ' ' + t('of') + ' ~' + fmtSize(total);
  else if (done) $('#progSize').textContent = fmtSize(done);
  if (PROG) {
    if (speed != null && speed > 0)
      PROG.speedEwma = PROG.speedEwma > 0 ? PROG.speedEwma * 0.6 + speed * 0.4 : speed;
    if (done) PROG.done = done;
    if (total) PROG.total = total;
    renderEta();
  }
};
window.vaultResume = (kind) => {
  const tEl = $('#progTitle'), box = $('#progBox');
  if (kind === 'lost') {
    if (PROG) PROG.reconnect = true;
    if (tEl) tEl.textContent = t('reconnect_lost');
    if (box) box.classList.add('reconnecting');
    const e = $('#progEta'); if (e) e.textContent = '';
    log(t('reconnect_lost'));
  } else {
    if (PROG) PROG.reconnect = false;
    if (tEl) tEl.textContent = (PROG && PROG.title) || t('prog_copy');
    if (box) box.classList.remove('reconnecting');
    log(t('reconnect_go'));
  }
};
window.vaultAppStart = () => { toast(t('app_exporting')); };
window.vaultAppProgress = (i) => { /* счётчик файлов — виден в логе */ };
window.vaultAppDone = (ok, n, dest) => {
  if (ok) toast(t('extracted', { n: n, dest: dest }));
  else toast(dest || t('extract_fail'), false);
};
window.vaultAppUpStart = (n) => { toast(t('app_uploading')); };
window.vaultAppUploaded = (ok, n, pth) => {
  if (ok) {
    toast(t('app_uploaded', { n: n }));
    // обновим текущую папку, чтобы увидеть добавленные файлы
    if (BR.app && BR.app.view === 'browse' && BR.app.bundle)
      openAppDir(BR.app.bundle, BR.app.name, BR.app.path);
  } else toast(pth || t('app_upload_fail'), false);
};
window.vaultUpdStart = () => { const b = $('#ubGet'); if (b) { b.disabled = true; b.textContent = t('upd_downloading', { p: 0 }); } };
window.vaultUpdProgress = (p) => { const b = $('#ubGet'); if (b) b.textContent = t('upd_downloading', { p: p }); };
window.vaultUpdDone = (ok, pth) => {
  UPD_DL = false;
  const b = $('#ubGet'); if (b) { b.disabled = false; b.textContent = t('upd_get'); }
  if (ok) { toast(t('upd_downloaded')); hideUpdate(false); }
  else toast(pth || t('upd_dl_fail'), false);
};
window.vaultLog = (msg) => log(msg);
let CANCELLING = false;
// Концовка прогресса: черепаха доигрывает реакцию (успех / сбой / отмена), затем прогресс скрывается.
function endProgress(kind, after) {
  const box = $('#progBox');
  const finish = () => { if (after) after(); };
  if (CANCELLING) { kind = 'cancel'; CANCELLING = false; }
  if (!box || box.classList.contains('hide')) { finish(); return; }
  box.classList.remove('reconnecting', 'done', 'failed', 'cancelled');
  if (kind === 'done') { setProgress(100); $('#progTitle').textContent = t('prog_done'); box.classList.add('done'); }
  else if (kind === 'cancel') { $('#progTitle').textContent = t('prog_cancelled'); box.classList.add('cancelled'); }
  else { $('#progTitle').textContent = t('prog_failed'); box.classList.add('failed'); }
  const live = $('#progLive'); if (live) live.textContent = $('#progTitle').textContent;  // озвучить итог
  _annBucket = -1;
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion:reduce)').matches;
  const dur = kind === 'done' ? 1350 : (kind === 'cancel' ? 1050 : 1200);
  setTimeout(() => { box.classList.remove('done', 'failed', 'cancelled'); showProgress(false); finish(); }, reduce ? 150 : dur);
}
window.vaultDone = (ok, msg) => {
  PROG = null;
  if (msg) log(msg);
  endProgress(ok === false ? 'fail' : 'done', () => { setStatus(true); refresh(); });
};
window.vaultError = (msg) => {
  PROG = null;
  if (msg) { log(t('err') + ': ' + msg); toast(msg, false); }
  endProgress('fail');
};
window.vaultDevice = () => refresh();

/* --- demo data for preview --- */
function demo() {
  const disc = new URLSearchParams(location.search).get('state') === 'connect';
  setStatus(!disc);
  setConnected(!disc);
  if (disc) { STATE.demo = true; renderBackups([]); return; }
  setStatus(true);
  STATE.demo = true;
  setSampleDevice();
  const bd = (d, m, y, time) => `${shortDate(m, d)} ${y}, ${time}`;
  const gb = UNITS[LANG][3];
  renderBackups([
    { date: bd(11, 12, 2026, '14:05'), size: '4.5 ' + gb },
    { date: bd(10, 12, 2026, '22:30'), size: '4.4 ' + gb },
    { date: bd(3, 12, 2026, '08:12'), size: '4.1 ' + gb },
    { date: bd(28, 11, 2026, '19:40'), size: '3.9 ' + gb },
  ]);
  log(t('log_found'));
  log(t('log_ready'));
}

window.addEventListener('DOMContentLoaded', () => {
  const p = new URLSearchParams(location.search);
  if (p.get('lang') && LANGS.includes(p.get('lang'))) LANG = p.get('lang');
  applyI18n();
  applyTheme(currentTheme());  // синхронизируем иконку с темой, которую задал ранний скрипт
  wire();

  // --- экран-заставка при запуске ---
  const splash = $('#splash');
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const skipSplash = p.get('nosplash') === '1' || !!p.get('browse') || reduce;
  function hideSplash(instant) {
    if (!splash) return;
    if (instant) { splash.classList.add('instant'); return; }
    splash.classList.add('gone');
    setTimeout(() => { if (splash) splash.style.display = 'none'; }, 520);
  }
  const t0 = Date.now();
  // Не уходим в демо раньше времени: сперва ждём мост pywebview, затем refresh()
  // сам решит реал/демо. При явных демо-флагах (скриншоты) ждать не нужно.
  const demoFlags = p.get('nosplash') === '1' || p.get('state') || p.get('browse')
    || p.get('update') || p.get('android') || p.get('demo') === '1'
    || p.get('enc') === '1' || p.get('notools') === '1';
  const ready = (demoFlags ? Promise.resolve(false) : whenApiReady()).then(() => refresh());
  if (skipSplash) {
    hideSplash(true);
  } else {
    ready.finally(() => setTimeout(hideSplash, Math.max(0, 1200 - (Date.now() - t0))));
    setTimeout(() => hideSplash(), 2600);  // предохранитель
  }
  // версия в «О программе» + тихая проверка обновлений вскоре после запуска
  // (после ready — когда мост pywebview уже готов, иначе покажется запасная версия)
  ready.finally(() => loadVersion());
  ready.finally(() => setTimeout(checkUpdates, 1400));

  // демо баннера обновления (для скриншотов)
  if (p.get('update')) {
    showUpdate({ update: true, version: p.get('update') === '1' ? '1.1.0' : p.get('update'),
      url: 'https://github.com/OWNER/REPO/releases/latest' });
  }

  if (p.get('state') === 'backup') {
    showProgress(true);
    $('#progTitle').textContent = t('prog_copy');
    setProgress(46, 13200000, 4800000000, 10400000000);
    PROG = { t0: Date.now() - 6000, aT: Date.now(), aPct: 46, lastPct: 46,
             rateEwma: 0, speedEwma: 13200000, done: 4800000000, total: 10400000000 };
    renderEta();
    $('#logEl').innerHTML = '';
    const dl = { ru: ['Устройство доверено.', 'Начинаю полный бэкап…', 'Копирование медиатеки…', 'Receiving files'],
      en: ['Device trusted.', 'Starting full backup…', 'Copying media library…', 'Receiving files'],
      uk: ['Пристрій довірено.', 'Починаю повний бекап…', 'Копіювання медіатеки…', 'Receiving files'] };
    (dl[LANG] || dl.ru).forEach(log);
  }
  const endSt = p.get('state');  // демо концовок черепахи: done | fail | cancel
  if (endSt === 'done' || endSt === 'fail' || endSt === 'cancel') {
    const map = { done: ['done', t('prog_done'), 100], fail: ['failed', t('prog_failed'), 68], cancel: ['cancelled', t('prog_cancelled'), 54] };
    const [cls, title, pct] = map[endSt];
    showProgress(true);
    setProgress(pct, 13200000, pct / 100 * 10.4e9, 10400000000);
    $('#progTitle').textContent = title;
    $('#progBox').classList.add(cls);
  }
  if (p.get('enc') === '1') { $('#encToggle').checked = true; $('#pwRow').classList.remove('hide'); $('#pwInput').value = $('#pwConfirm').value = 'Str0ng·Pass!2026'; $('#pwInput').dispatchEvent(new Event('input')); }
  if (p.get('notools') === '1') { showToolsMissing({ missing: ['idevicebackup2'], os: p.get('os') || 'darwin' }); }

  // --- демо панели моста Android (для скриншотов) ---
  const ad = p.get('android');
  if (ad) {
    openAndroid();
    if (ad === 'done') {
      setTimeout(() => {
        AB.state = 'done';
        AB.result = { phone: 1326, skipped: 14, folder_n: 366, contacts: 248,
          folder: '/Users/maria/iPhoneBackups/AndroidImport' };
        AB.dev = { model: 'Pixel 8', android: '15' };
        abRender();
      }, 60);
    } else if (ad === 'busy') {
      setTimeout(() => {
        AB.state = 'busy'; AB.phase = 'push'; AB.pct = 62;
        AB.dev = { model: 'Pixel 8', android: '15' };
        AB.prog = { t0: Date.now() - 9000, done: 1120 * 1024 * 1024,
          total: 1800 * 1024 * 1024, speed: 48 * 1024 * 1024, file: 'IMG_4877.HEIC' };
        abRender();
      }, 60);
    } else if (ad === 'connect') {
      setTimeout(() => { AB.state = 'no_dev'; abRender(); }, 60);
    } else if (ad === 'unauth') {
      setTimeout(() => { AB.state = 'unauth'; abRender(); }, 60);
    }
  }

  // --- browser demo states (for screenshots) ---
  const br = p.get('browse');
  if (br) {
    openBrowse({ date: shortDate(12, 11) + ' 2026, 14:05' }).then(() => {
      const cat = CATS.some((c) => c.key === br) ? br : 'photos';
      selectCat(cat).then(() => {
        if (p.get('sel')) {
          const items = (BR.items[cat] || []).slice(0, Number(p.get('sel')) || 3);
          items.forEach((it) => BR.sel[cat].add(it.id));
          renderMain(); updateBar();
        }
        if (p.get('fyear')) setPeriod(+p.get('fyear'), p.get('fmonth') ? +p.get('fmonth') : null, null);
        if (p.get('fmenu')) { const m = $('#brPlaceMenu'); if (m) m.classList.remove('hide'); }
        const pv = p.get('preview');
        if (pv === 'photo') openPhoto(BR.items.photos[1]);
        else if (pv === 'note') openNote(BR.items.notes[1]);
        else if (pv === 'contact') openContact(BR.items.contacts[0]);
      });
    });
  }
});
