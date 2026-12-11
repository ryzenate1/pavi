UPDATE portfolio
SET content = json_set(content, '$.heroMiddle', 'Taking my', '$.heroEnd', 'time')
WHERE json_extract(content, '$.heroMiddle') = 'learns by'
  AND json_extract(content, '$.heroEnd') = 'making';

UPDATE portfolio
SET content = json_set(content, '$.introduction', 'I’m 18 and studying Computer Science in Padur. This is my little corner for the things I love.')
WHERE json_extract(content, '$.introduction') = 'I’m an 18-year-old Computer Science student learning how things work and dreaming up what I can make with them.';

UPDATE portfolio
SET content = json_set(content, '$.about', 'I like sleeping in, cats, and spending time with my boyfriend, Riyaz. Give me an easy afternoon and I’m happy.')
WHERE json_extract(content, '$.about') = 'A little dreamy, a little nerdy, and very fond of cats. I spend my days somewhere between lecture notes and daydreams, studying how computers think and collecting little things that make an ordinary day feel special.';

UPDATE portfolio
SET content = json_set(content, '$.contact', 'Come say a little hello.')
WHERE json_extract(content, '$.contact') = 'For project ideas, student collaborations, or a little hello.';
