/* =====================================================================
   НАСТРОЙКИ ИГРЫ. Здесь всё, что может понадобиться поменять без программиста.
   ===================================================================== */
window.VN_CONFIG = {
  title: 'Рожденная Луной',
  saveKey: 'rl_demo_save_v1',

  /* ---------------- СТАТЫ ----------------
     Какой значок к какому стату, пока НЕИЗВЕСТНО: названия ниже временные.
     id     - имя переменной в сценарии Ink (VAR thirst = 0 и т.д.), латиницей
     name   - как стат называется в игре
     icon   - файл значка в assets/ui/ (256 x 256, PNG)
     Порядок в списке = порядок на экране характеристик. */
  stats: [
    { id: 'thirst',  name: 'Жажда',           icon: 'stat_icon_fangs.png'  },
    { id: 'insight', name: 'Проницательность', icon: 'stat_icon_eye.png'    },
    { id: 'faith',   name: 'Вера',            icon: 'stat_icon_cross.png'  },
    { id: 'heart',   name: 'Сердце',          icon: 'stat_icon_heart.png'  },
  ],
  /* Стат «Страх»: пятый стат, показывается так же, как остальные (значок и число).
     У стата одно название, оно видно только в плашке прибавки и по нажатию на значок. */
  fear: { id: 'fear', name: 'Страх', icon: 'stat_icon_collar.png' },

  /* ---------------- ПОЛОЖЕНИЕ ОКОН ТЕКСТА ----------------
     Координаты на сцене 1440 x 2560 (вертикаль от верха).
     Персонаж 1100 x 2000 стоит у нижнего края, фигура до колен, пояс примерно на y = 1680.
     dialogTop   - верхний край окна реплики (героиня, остальные, мысли): окно на уровне пояса
     narrationY  - вертикальный центр окна повествования без персонажа (середина экрана) */
  layout: { dialogTop: 1640, narrationY: 1280 },

  /* ---------------- ПЕРСОНАЖИ ----------------
     file - начало имени файлов в assets/char/:
       <file>_body.png, <file>_face_<эмоция>.png, <file>_outfit_<наряд>.png
     side - left (героиня) или right (все остальные)
     art  - false, пока картинок нет: персонаж не рисуется, метки show/emo
            просто запоминаются. Положили файлы - поставьте true.
     Имя (name) пишется в сценарии перед двоеточием: «Дамиан: текст». */
  characters: {
    mc:     { name: 'Мира',   file: 'mc',          side: 'left',  face: 'neutral', outfit: null, heroine: true, art: false },
    damian: { name: 'Дамиан', file: 'char_damian', side: 'right', face: 'neutral', outfit: null, art: false },
  },
  /* Слово перед двоеточием для мыслей героини: «Мысли: текст» */
  thoughtWord: 'Мысли',

  /* ---------------- ВАЛЮТА ----------------
     Бесконечная, тратится только для вида. */
  currency: { name: 'Кристаллы', start: 250, icon: null /* например 'ui_currency.png' */ },

  /* Скорость появления текста, символов в секунду */
  textSpeed: 70,

  /* Частицы по умолчанию: dust, embers или none */
  weather: 'dust',

  /* ---------------- ЖИВЫЕ ФОНЫ ----------------
     Эффекты поверх конкретного фона (координаты в пикселях фона 1440 x 2560):
     glows   - мерцающие огоньки (свечи) и мягкие свечения (луна)
     rays    - лучи света: x,y откуда, w ширина сверху, w2 внизу, h длина
     fog     - туман: y верх полосы, h высота, opacity, color
     weather - частицы для этого фона */
  scenes: {
    castle_hall_night: {
      glows: [
        { x: 160,  y: 1062, r: 230, color: '255,170,90',  flicker: true },
        { x: 1293, y: 1062, r: 230, color: '255,170,90',  flicker: true },
        { x: 720,  y: 610,  r: 260, color: '190,205,255', pulse: true },
      ],
      rays: [{ x: 735, y: 620, w: 360, w2: 900, h: 1150, color: '200,212,255', opacity: .16 }],
      fog: { y: 1350, h: 900, opacity: .26, color: '150,140,190' },
      weather: 'dust',
    },
    balcony_night: {
      glows: [{ x: 992, y: 421, r: 420, color: '220,225,255', pulse: true }],
      fog: { y: 980, h: 760, opacity: .34, color: '170,170,205' },
      weather: 'embers',
    },
  },
  /* Обложка (экран загрузки) */
  cover: { moon: { x: 885, y: 1045, r: 420 }, fog: { y: 1350, h: 1000, opacity: .32, color: '200,170,190' } },
  /* Подсказки на экране загрузки */
  tips: ['Луна помнит каждое имя…', 'Некоторые договоры скрепляют кровью.', 'Каждый выбор оставляет след.'],

  /* ---------------- ЗАМЕНА ОТДЕЛЬНЫХ ЭЛЕМЕНТОВ ----------------
     Основное оформление лежит в assets/ui/frame/. Чтобы подменить элемент своим PNG,
     положите файл в assets/ui/ и поставьте on: true. slice = ширина
     «неизменяемых» краёв в пикселях (углы не растягиваются, середина тянется). */
  skins: {
    dialog:     { on: false, file: 'ui_dialog_box.png',         slice: 120 },
    thought:    { on: false, file: 'ui_thought_box.png',        slice: 120 },
    narration:  { on: false, file: 'ui_narration_box.png',      slice: 120 },
    nameplate:  { on: false, file: 'ui_name_plate.png',         slice: 50  },
    choice:     { on: false, file: 'ui_choice_normal.png',      slice: 60, pressed: 'ui_choice_pressed.png' },
    choicePaid: { on: false, file: 'ui_choice_paid_normal.png', slice: 60, pressed: 'ui_choice_paid_pressed.png' },
    notify:     { on: false, file: 'ui_notification.png',       slice: 60  },
    start:      { on: false, file: 'ui_btn_start_normal.png',   slice: 60, pressed: 'ui_btn_start_pressed.png' },
    menuBtn:    { on: false, file: 'ui_menu_button.png',        slice: 0   },
    menuPanel:  { on: false, file: 'ui_menu_panel.png',         slice: 80  },
    currency:   { on: false, file: 'ui_currency_counter.png',   slice: 50  },
  },
};
