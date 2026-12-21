# Price PoE2 Checker

Оверлей для проверки цен на предметы в Path of Exile 2. Основан на [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2) версии 1.0.104. Сохранены исходные алгоритмы поиска, фильтры, горячие клавиши и виджеты.

## Быстрый старт

Запусти приложение и открой игру в оконном или оконном полноэкранном режиме. Если Exiled Exchange 2 уже запущен, закрой его, чтобы горячие клавиши не конфликтовали.

| Клавиши по умолчанию | Действие |
| --- | --- |
| Ctrl + D | Проверить цену предмета под курсором |
| Ctrl + Alt + D | Открыть проверку цены и оставить окно на экране |
| Shift + Space | Открыть оверлей с виджетами и настройками |
| Alt + W | Открыть страницу предмета в вики |

## Настройки и обновления

Программа использует отдельный профиль. Чтобы перенести прежние настройки на Windows, закрой обе программы и скопируй папку `%APPDATA%\exiled-exchange-2\apt-data` в `%APPDATA%\price-poe2-checker\apt-data`. Если в новом профиле уже есть настройки, перед заменой сохрани резервную копию. Исходная папка остаётся на месте.

Обновления берутся из [релизов этого форка](https://github.com/DiabloodOfficial/Price-PoE2-Checker/releases). Сборка установщика Windows имеет имя `Price-PoE2-Checker-Setup-1.0.104.exe`. Доступность обновлений зависит от публикации релизов.

## Сборка для Windows x64

В корневой папке проекта открой PowerShell с установленным Node.js 24 и npm.

```powershell
cd renderer
npm ci
npm run build
cd ..\main
npm ci
npm run build
npm run package -- --win --x64 --publish never
```

Установщик и переносимая версия появятся в `main\dist`.

## Происхождение и лицензия

В основе проекта лежат работы [Kvan7](https://github.com/Kvan7/Exiled-Exchange-2) и [SnosMe](https://github.com/SnosMe/awakened-poe-trade). Текст [лицензии MIT](LICENSE) и авторские уведомления сохранены.

## Tool showcase

| Gem                                                | Rare                                                 | Unique                                                   | Currency                                                     |
| -------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------ |
| ![Gem Check](./docs/reference-images/GemCheck.png) | ![Rare Check](./docs/reference-images/RareCheck.png) | ![Unique Check](./docs/reference-images/UniqueCheck.png) | ![Currency Check](./docs/reference-images/CurrencyCheck.png) |

### Development

See [DEVELOPING.md](./DEVELOPING.md)

### Acknowledgments

- [awakened-poe-trade](https://github.com/SnosMe/awakened-poe-trade)
- [libuiohook](https://github.com/kwhat/libuiohook)
- [RePoE](https://github.com/brather1ng/RePoE)
- [poeprices.info](https://www.poeprices.info/)
- [poe.ninja](https://poe.ninja/)

![graph](https://i.imgur.com/MATqhv7.png)
