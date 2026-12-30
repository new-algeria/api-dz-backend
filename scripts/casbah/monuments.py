"""Monuments nommés de la maquette : liste tenue à la main, d'après les noms d'OpenStreetMap (identifiant du contour).

Seulement des lieux de patrimoine : ni école, ni administration, ni bâtiment militaire ou de police.
"""

MONUMENTS: dict[str, tuple[str, str, str]] = {
    "w267210976": ("Mosquée Ketchaoua", "Ketchaoua Mosque", "جامع كتشاوة"),
    "r16270848": ("Djamaa El Djedid (Nouvelle Mosquée)", "Djamaa El Djedid (New Mosque)", "الجامع الجديد"),
    "r17977173": ("Djamaa El Kebir (Grande Mosquée)", "Djamaa El Kebir (Great Mosque)", "الجامع الكبير"),
    "w265277714": ("Mosquée Ali Betchine", "Ali Betchine Mosque", "مسجد علي بتشين"),
    "w1184434724": ("Mosquée Sidi Ramadan", "Sidi Ramadan Mosque", "مسجد سيدي رمضان"),
    "w1174556971": ("Mosquée Safir", "Safir Mosque", "مسجد سفير"),
    "w1174562110": ("Mosquée Sidi Mohamed Chérif", "Sidi Mohamed Cherif Mosque", "مسجد سيدي محمد شريف"),
    "w1173895775": ("Mosquée Ibn Farès", "Ibn Fares Mosque", "مسجد ابن فارس"),
    "w679339217": ("Mosquée El Barani", "El Barani Mosque", "مسجد البراني"),
    "w390274327": ("Mosquée du Dey", "The Dey's Mosque", "جامع الداي"),
    "w1287521503": ("Mosquée Sidi Abderrahmane", "Sidi Abderrahmane Mosque", "مسجد سيدي عبد الرحمن"),
    "w295698473": ("Médersa Thaâlibia", "Thaalibia School", "المدرسة الثعالبية"),
    "r17800447": ("Dar Aziza", "Dar Aziza", "دار عزيزة"),
    "r20325219": ("Dar Hassan Pacha", "Dar Hassan Pacha", "دار حسن باشا"),
    "r5674333": ("Dar Mustapha Pacha (musée de l'Enluminure)", "Dar Mustapha Pacha (Museum of Illumination)", "دار مصطفى باشا (متحف الزخرفة والمنمنمات)"),
    "w1267569904": ("Dar Ahmed Pacha", "Dar Ahmed Pacha", "دار أحمد باشا"),
    "r17730336": ("Dar El Hamra", "Dar El Hamra", "دار الحمراء"),
    "w390274332": ("Dar El Baroud (la Poudrière)", "Dar El Baroud (Powder Magazine)", "دار البارود"),
    "w1311808063": ("Bab Jdid", "Bab Jdid", "باب جديد"),
    "w26610030": ("Théâtre national algérien", "Algerian National Theatre", "المسرح الوطني الجزائري"),
    **dict.fromkeys(("r17839593", "r17637491", "r17637534"), ("Palais des Raïs (Bastion 23)", "Palace of the Rais (Bastion 23)", "قصر رياس البحر (الحصن 23)")),
}
