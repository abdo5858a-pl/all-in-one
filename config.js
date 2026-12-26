// رقم واتساب صاحب التطبيق بكود الدولة من غير + (مثلًا 201001234567)، وسعر الاشتراك بالجنيه، ومدته بالأيام
const SUB = { whatsapp: '', price: 0, days: 30 };

// بصمة المفتاح اللي في الرابط الخاص بصاحب التطبيق (المفتاح نفسه مش مكتوب هنا)
const OWNER_HASH = 'a400a7f420f72a2e371bd2cf2c32ff6d45512e715fbcccd7d25de07e402e0e67';
// أكواد الاشتراك متوقّعة: أي جهاز يقدر يتأكد من الكود بـ x و y، ومفتاح التوقيع متشفّر بمفتاح صاحب التطبيق
const SIGN = { x: 'hOGB82XTj5HRw8ja2ABOPUb4cYajzjtp_XuMlnm-25Q', y: '7PxHhrgewe2Bg8XWZNgVw9PVbNMLwZ22NH3mbQ6CsDw', iv: 'rmiTMObAEGocsw-K', box: 'g-74xiw904OLoA658bj0qV2_1bR-AAWoOiJxDgGPiaJjBAr4njrUI71qGZRqEZsFAbShpd2NODCbQ54' };
