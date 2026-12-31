// Personal drills only. A question keeps the same ID and canonical choice number
// when the student shuffles or retries the four displayed options. No class results or XP.
(() => {
'use strict';
const courses={
 idiom:{title:'사자성어',labels:['일상 속 기본 표현','헷갈리는 표현','작품 속 정서와 태도']},
 sound:{title:'음운 변동',labels:['변동의 종류','조건에 따른 발음','복합 변동과 예외']}
};
// Each row stores the cue, Hanja or prompt, choices, key and original explanation.
// Pronunciation items follow the National Institute of Korean Language's 표준 발음법
// (notably 제9~20항, 제23~26항 and 제29항). Vowel length is omitted throughout.
const bank={
 idiom: [
  [
   ["일석이조", "一石二鳥", ["두 가지 중 하나를 고름", "한 가지 일로 두 이익을 얻음", "작은 이익에 큰 것을 잃음", "둘의 힘을 하나로 합침"], 2, "돌 하나로 새 두 마리를 잡는 셈이에요. 한 번의 행동에서 두 가지 성과를 얻는다는 데 주목하세요."],
   ["작심삼일", "作心三日", ["깊이 고민한 뒤 결정함", "마음을 다잡고 끝까지 해냄", "평소 실력을 한 번에 보여 줌", "굳은 결심이 오래가지 못함"], 4, "결심한 마음이 사흘을 못 간다는 뜻이에요. 실제로 며칠이 지났는지보다 얼마나 쉽게 포기했는지가 중요해요."],
   ["우왕좌왕", "右往左往", ["방향을 정하고 곧장 나아감", "한쪽 말만 듣고 판단함", "갈피를 못 잡고 이리저리 오감", "양쪽의 사정을 고루 살핌"], 3, "오른쪽으로 갔다가 왼쪽으로 가는 모습을 떠올려 보세요. 어디로 가야 할지 몰라 허둥대는 상황이에요."],
   ["금상첨화", "錦上添花", ["좋은 일에 좋은 일이 더해짐", "괴로운 일이 끝나고 기쁨이 옴", "나쁜 일이 행운의 계기가 됨", "겉모습만 화려하고 실속이 없음"], 1, "이미 고운 비단 위에 꽃까지 얹었어요. 처음부터 좋은 상황이었다는 점이 ‘전화위복’과 달라요."],
   ["설상가상", "雪上加霜", ["모진 고생 끝에 복이 찾아옴", "걱정하던 일이 끝내 일어나지 않음", "사소한 걱정을 크게 부풀림", "곤란한 상황에 또 어려움이 생김"], 4, "눈이 쌓인 위에 서리까지 내렸어요. 지각했는데 준비물까지 두고 온 상황을 떠올리면 쉬워요."],
   ["동문서답", "東問西答", ["묻지 않아도 속마음을 알아챔", "묻는 말과 상관없는 대답을 함", "한 질문에 여러 답을 제시함", "질문을 받고도 입을 다묾"], 2, "동쪽을 물었더니 서쪽을 답했어요. 언제 왔느냐는 물음에 배가 고프다고 대답하는 경우예요."],
   ["이심전심", "以心傳心", ["말을 바꾸어 상대를 속임", "서로 다른 생각으로 다툼", "말을 하지 않아도 서로 마음이 통함", "여럿이 의견을 주고받아 결정함"], 3, "마음에서 마음으로 뜻이 전해져요. 눈빛만 보고도 친구가 원하는 걸 알아차렸다면 딱 맞는 말이에요."],
   ["다다익선", "多多益善", ["많으면 많을수록 더 좋음", "무엇이든 넘치면 해로움", "적은 것을 쌓아 크게 이룸", "많은 것 가운데 하나를 고름"], 1, "‘익(益)’은 여기서 ‘더욱’이라는 뜻이에요. 양이 많아질수록 좋다고 여길 때 써요."],
   ["고진감래", "苦盡甘來", ["고생이 끝난 뒤 즐거움이 찾아옴", "달콤한 유혹에 넘어가 후회함", "좋은 일과 나쁜 일이 동시에 생김", "편안한 동안에 위기를 준비함"], 1, "쓴맛이 다하면 단맛이 찾아온다는 뜻이에요. 괴로움에서 기쁨으로 바뀌는 순서를 기억하세요."],
   ["자업자득", "自業自得", ["남이 한 일을 자기 공으로 돌림", "자신이 한 일의 결과를 스스로 받음", "남의 도움 없이 홀로 살아감", "남이 저지른 일까지 책임짐"], 2, "자신이 한 일이 자신에게 돌아와요. 특히 잘못을 저질러 그 대가를 치를 때 많이 쓰여요."],
   ["역지사지", "易地思之", ["기존 생각을 끝까지 고집함", "다른 사람에게 판단을 맡김", "자기에게 유리하게 해석함", "서로 처지를 바꾸어 생각해 봄"], 4, "바꿀 역(易), 자리 지(地)예요. 내가 저 사람의 입장이라면 어떨지 생각해 보는 태도예요."],
   ["일취월장", "日就月將", ["한 가지 일에 온 마음을 쏟음", "처음 세운 목표를 자주 바꿈", "실력이 나날이 크게 나아짐", "긴 시간을 헛되이 보냄"], 3, "날마다 이루고 달마다 나아간다는 뜻이에요. 공부나 운동 실력이 눈에 띄게 늘 때 써요."],
  ],
  [
   ["오리무중", "五里霧中", ["앞일을 훤히 내다봄", "어려운 일에서 간신히 벗어남", "일의 실마리나 행방을 알 수 없음", "복잡한 일을 단번에 해결함"], 3, "여기서 오리는 거리인 ‘오 리(五里)’예요. 자욱한 안개 속처럼 어디로 가야 할지 단서를 찾기 어려워요."],
   ["동상이몽", "同床異夢", ["서로의 차이를 인정하고 배려함", "비슷한 처지의 사람끼리 위로함", "다른 방법으로 같은 목표를 이룸", "같이 행동하면서 속으로는 뜻이 다름"], 4, "같은 침상에서 서로 다른 꿈을 꿔요. 겉으로 같은 일에 참여해도 각자 노리는 바가 다를 때 써요."],
   ["견물생심", "見物生心", ["사물을 보고 지나간 일을 떠올림", "물건을 보니 갖고 싶은 마음이 생김", "눈에 보이는 사실만 믿음", "겉모습을 보고 사람을 판단함"], 2, "물건을 보는 것이 욕심을 일으키는 계기예요. 살 생각이 없다가 진열된 신발을 보고 마음이 바뀐 경우죠."],
   ["교각살우", "矯角殺牛", ["작은 흠을 고치려다 큰일을 그르침", "잘못된 습관을 제때 고침", "작은 희생으로 큰 이익을 얻음", "한 가지 재주로 많은 일을 해냄"], 1, "소의 뿔을 바로잡으려다 소를 죽인다는 말이에요. 사소한 결점에 매달려 더 중요한 것을 잃게 돼요."],
   ["조삼모사", "朝三暮四", ["정한 규칙을 하루에도 여러 번 바꿈", "얕은 꾀로 남을 속이거나 농락함", "욕심을 버리고 현재에 만족함", "당장 손해를 보고 뒤에 이익을 얻음"], 2, "아침 세 개와 저녁 네 개를 바꿔 줘도 합은 일곱이에요. 눈앞의 차이를 이용해 상대를 속이는 고사예요."],
   ["조령모개", "朝令暮改", ["법령이나 방침을 자주 바꿈", "말을 돌려 상대를 속임", "정한 규칙을 융통성 없이 지킴", "실행하기 전에 충분히 의논함"], 1, "아침에 내린 명령을 저녁에 고쳐요. ‘조삼모사’와 달리 방침이 오락가락한다는 점이 중심이에요."],
   ["과유불급", "過猶不及", ["부족한 것은 시간이 지나면 채워짐", "무엇이든 많으면 많을수록 좋음", "지나간 잘못은 들추지 않는 게 좋음", "지나친 것은 미치지 못한 것과 같음"], 4, "‘과(過)’는 지나침, ‘불급(不及)’은 미치지 못함이에요. 어느 쪽이든 적절한 정도에서 벗어났어요."],
   ["전화위복", "轉禍爲福", ["좋은 일에 더 좋은 일이 겹침", "복을 얻고도 그 가치를 모름", "앞으로 닥칠 불행에 미리 대비함", "재앙이 바뀌어 오히려 복이 됨"], 4, "화(禍)가 복(福)으로 바뀌어요. 실패한 경험 덕분에 더 좋은 길을 찾게 된 경우에 어울려요."],
   ["새옹지마", "塞翁之馬", ["꾸준히 노력하면 반드시 보상받음", "위험할 때는 익숙한 길로 돌아가야 함", "인생의 좋고 나쁜 일을 예측하기 어려움", "한 번 놓친 기회는 다시 오지 않음"], 3, "변방 노인의 말이 달아난 일이 뜻밖의 복으로, 그 복이 다시 화로 이어져요. 당장 보이는 결과만으로 길흉을 단정하기 어려워요."],
   ["구사일생", "九死一生", ["목표를 위해 목숨까지 걸고 싸움", "죽을 고비에서 가까스로 살아남음", "아주 긴 세월을 건강하게 살아감", "남을 살리기 위해 자신을 희생함"], 2, "죽을 가능성이 훨씬 큰 상황에서 겨우 목숨을 건졌어요. 실제로 아홉 번 위기를 겪어야 하는 건 아니에요."],
   ["아전인수", "我田引水", ["남의 어려움을 자기 일처럼 여김", "서로 양보하여 갈등을 해결함", "자기에게만 유리하게 생각하거나 행동함", "공평한 기준으로 여럿의 몫을 나눔"], 3, "자기 논으로만 물을 끌어들이는 모습이에요. 같은 규칙도 자기에게 유리한 방향으로만 해석하는 태도를 꼬집어요."],
   ["각주구검", "刻舟求劍", ["사정이 바뀌어도 옛 방법만 고집함", "결심이 자주 바뀌어 일을 그르침", "작은 단서로 큰 문제를 해결함", "사소한 잘못도 철저히 반성함"], 1, "칼을 물에 빠뜨린 뒤 배에 그 위치를 새겼어요. 배는 움직이는데 표시만 믿으니 칼을 찾기 어렵겠죠."],
  ],
  [
   ["표리일체", "表裏一體", ["겉으로 한 말과 속마음이 다름", "두 대상의 위치가 서로 뒤바뀜", "서로 무관한 두 일이 우연히 겹침", "두 대상이 떼기 어려울 만큼 밀접함"], 4, "겉과 속이 한 몸이라는 뜻이에요. 작품의 내용과 형식처럼 서로 긴밀하게 맞물린 관계를 설명할 때 써요."],
   ["표리부동", "表裏不同", ["겉과 속이 밀접하게 연결됨", "겉으로 드러낸 모습과 속마음이 다름", "생각과 행동이 흔들림 없이 한결같음", "말로 표현하지 않아도 서로 마음이 통함"], 2, "‘부동’은 같지 않다(不同)는 뜻이에요. 앞에서는 돕겠다며 뒤에서는 방해하는 인물을 떠올리세요."],
   ["각골난망", "刻骨難忘", ["받은 은혜가 너무 커서 잊을 수 없음", "사무친 원한을 풀 기회를 노림", "고향의 풍경을 잊지 못해 그리워함", "과거의 잘못을 두고 깊이 후회함"], 1, "뼈에 새겨 두어 잊기 어려울 정도의 은혜예요. ‘뼈에 새긴다’는 말만 보고 원한으로 해석하지 않도록 주의하세요."],
   ["혼연일체", "渾然一體", ["겉으로는 함께하나 속으로는 뜻이 다름", "상대의 마음에 자신의 감정을 떠넘김", "생각이나 행동 등이 완전히 하나로 어우러짐", "세상의 일에 마음을 쓰지 않고 홀로 지냄"], 3, "화음처럼 서로 어울려 하나가 된 상태예요. 인물들이 한뜻으로 힘을 모으는 장면에도 쓸 수 있어요."],
   ["물아일체", "物我一體", ["자신의 처지와 자연의 차이를 깨달음", "사물을 통해 지나간 일을 떠올림", "속세에 나아가 자신의 뜻을 펼침", "외부의 대상과 자신이 하나가 됨"], 4, "‘물(物)’과 ‘아(我)’의 경계가 사라져요. 화자가 자연을 바라보다 자신이 그 일부인 것처럼 느끼는 장면을 떠올리세요."],
   ["단사표음", "簞食瓢飮", ["진귀한 음식으로 풍성히 차린 잔치", "벗과 술을 나누며 즐기는 풍류", "나그네에게 아낌없이 베푸는 환대", "소박한 음식으로 꾸리는 가난한 살림"], 4, "대바구니에 담은 밥과 표주박에 담은 물이에요. 시에서 이런 음식이 나오면 화자의 검소하고 가난한 생활을 떠올리세요."],
   ["단표누항", "簞瓢陋巷", ["관직에 올라 부귀를 누리는 생활", "가난한 동네에서 사는 선비의 청빈한 생활", "고향을 떠나 이곳저곳을 떠도는 생활", "산해진미를 즐기는 호화로운 생활"], 2, "‘단표’는 밥을 담는 대바구니와 물을 마시는 표주박, ‘누항’은 누추한 거리예요. 소박하게 살아가는 선비의 형편이 드러나요."],
   ["안빈낙도", "安貧樂道", ["재물을 모아 가난에서 벗어나려 함", "세상에 쓰이지 못해 신세를 한탄함", "가난에도 마음 편히 도를 즐김", "가난한 백성의 고통을 함께 슬퍼함"], 3, "‘안빈’은 가난한 형편에도 편안히 지내는 것, ‘낙도’는 도를 즐기는 것이에요. 가난을 받아들이는 태도가 중요해요."],
   ["수구초심", "首丘初心", ["출세를 꿈꾸는 마음", "고향을 그리워하는 마음", "멀어진 벗을 원망하는 마음", "쇠락한 나라를 걱정하는 마음"], 2, "여우가 죽을 때 살던 굴이 있는 언덕 쪽으로 머리를 둔다는 이야기에서 나왔어요. 타향에서 고향을 그리는 마음과 연결돼요."],
   ["맥수지탄", "麥秀之嘆", ["망한 나라를 생각하며 느끼는 탄식", "농사가 잘되어 느끼는 기쁨", "세월이 빨리 흘러 늙어 가는 서러움", "재주를 알아주지 않는 세상에 대한 불만"], 1, "옛 궁궐 터에 보리만 무성한 광경을 보고 탄식한 고사예요. 눈앞의 풍경에 담긴 망국의 슬픔을 읽어야 해요."],
   ["우국충정", "憂國衷情", ["나라의 앞날을 걱정하는 진실한 마음", "관직을 버리고 고향으로 돌아가려는 마음", "자신의 명성을 후세에 남기려는 마음", "세속의 근심을 잊고 자연을 즐기는 마음"], 1, "‘우국’은 나라를 걱정한다는 뜻이에요. 나라의 위태로운 상황을 염려하는 화자의 마음에 어울려요."],
   ["유유자적", "悠悠自適", ["처지를 탓하며 세상과 담을 쌓음", "임을 기다리며 애타게 세월을 보냄", "속박을 벗어나 여유롭게 지냄", "마음에 둔 목표를 위해 부지런히 힘씀"], 3, "한가롭고 느긋하게 스스로 만족하며 지내는 모습이에요. 혼자 있어도 외로움보다 여유가 두드러질 때 어울려요."],
  ],
 ],
 sound: [
  [
   ["국물 → [궁물]", "첫 음절의 받침이 바뀐 이유는?", ["비음화", "유음화", "구개음화", "된소리되기"], 1, "뒤의 ㅁ은 코로 공기가 통하는 비음이에요. 그 앞의 ㄱ도 같은 위치에서 나는 비음 ㅇ으로 바뀌어요."],
   ["난로 → [날로]", "바뀐 자음과 변동의 이름은?", ["ㄹ이 ㄴ으로 바뀌는 비음화", "ㄴ이 ㄹ로 바뀌는 유음화", "ㄴ이 사라지는 탈락", "ㄹ이 새로 생기는 첨가"], 2, "원래의 두 자음 ㄴ과 ㄹ이 발음에서 ㄹ과 ㄹ이 됐어요. 앞의 ㄴ이 뒤의 ㄹ을 닮았어요."],
   ["같이 → [가치]", "받침 ㅌ이 ㅊ으로 바뀌는 현상은?", ["비음화", "유음화", "된소리되기", "구개음화"], 4, "ㅌ 뒤에 접미사 ‘-이’가 붙어 ㅊ으로 바뀌어요. 그대로 ㅌ이 넘어가는 [가티]와 구별하세요."],
   ["입학 → [이팍]", "ㅂ과 ㅎ에 일어난 변동의 유형은?", ["첨가", "탈락", "축약", "교체"], 3, "ㅂ과 ㅎ이 합쳐져 거센소리 ㅍ이 됐어요. 두 음운이 하나의 새 음운으로 합쳐졌으므로 축약이에요."],
   ["좋아 → [조아]", "발음할 때 사라지는 자음은?", ["ㅈ", "ㄱ", "ㅎ", "ㅇ"], 3, "어간 ‘좋-’에 모음으로 시작하는 어미 ‘-아’가 붙으면 ㅎ이 탈락해요. ‘아’의 첫 글자 ㅇ은 원래 소릿값이 없어요."],
   ["먹다 → [먹따]", "둘째 음절의 첫소리에 일어난 변화는?", ["된소리되기", "거센소리되기", "비음화", "구개음화"], 1, "받침 ㄱ 뒤에서 ㄷ이 된소리 ㄸ으로 바뀌어요. 거센소리라면 ㅌ으로 발음되어야 해요."],
   ["옷 → [옫]", "받침 ㅅ에 대한 설명으로 맞는 것은?", ["아무 소리도 나지 않고 탈락해요.", "음절 끝에서 ㄷ으로 교체돼요.", "ㅅ이 그대로 발음돼요.", "ㅅ과 ㅇ이 합쳐져 ㄷ이 돼요."], 2, "음절 끝에서 소리 나는 자음은 ㄱ, ㄴ, ㄷ, ㄹ, ㅁ, ㅂ, ㅇ이에요. ㅅ은 이 자리에서 ㄷ으로 바뀌어요."],
   ["닭 → [닥]", "겹받침에서 일어난 현상은?", ["구개음화", "ㄴ 첨가", "거센소리되기", "자음군 단순화"], 4, "겹받침 ㄺ 중 ㄹ이 탈락하고 ㄱ만 남아요. 이렇게 받침의 두 자음 중 하나만 소리 나는 현상이 자음군 단순화예요."],
   ["솜이불 → [솜니불]", "‘이’가 [니]로 발음되는 이유는?", ["ㄹ 탈락", "ㄴ 첨가", "ㅁ의 비음화", "ㅁ과 ㅇ의 축약"], 2, "‘솜’과 ‘이불’이 합쳐지면서 ‘이’ 앞에 없던 ㄴ이 생겼어요. 원래 있던 ㅁ은 그대로 남아요."],
   ["꽃이 → [꼬치]", "둘째 음절의 ㅊ은 어디서 왔을까요?", ["원래 받침 ㅊ이 뒤로 이어졌어요.", "받침 ㄷ이 ㅊ으로 바뀌었어요.", "없던 ㅊ이 새로 생겼어요.", "받침 ㅌ과 ㅎ이 합쳐졌어요."], 1, "꽃의 받침부터 이미 ㅊ이에요. 모음으로 시작하는 조사 ‘이’ 앞으로 그대로 이어 발음하므로 구개음화가 아니에요."],
   ["강릉 → [강능]", "‘릉’의 첫소리는 어떻게 바뀌나요?", ["ㅇ이 ㄴ으로 바뀌어요.", "ㄴ이 ㄹ로 바뀌어요.", "ㄹ이 탈락하고 모음만 남아요.", "ㄹ이 ㄴ으로 바뀌어요."], 4, "받침 ㅇ 뒤에 온 ㄹ이 비음 ㄴ으로 바뀌어요. 두 음절 사이에 ㄹ이 보인다고 무조건 유음화는 아니에요."],
   ["놓고 → [노코]", "거센소리 ㅋ을 만든 두 자음은?", ["ㄱ과 ㄱ", "ㄷ과 ㄱ", "ㅎ과 ㄱ", "ㄴ과 ㅎ"], 3, "‘놓-’의 ㅎ과 ‘-고’의 ㄱ이 합쳐져 ㅋ이 돼요. ㅎ이 그냥 사라진다면 [노고]가 되겠죠."],
  ],
  [
   ["꽃만", "표준 발음은?", ["[꼳만]", "[꼼만]", "[꼰만]", "[꼬만]"], 3, "받침 ㅊ은 자음 앞에서 ㄷ으로 바뀌고, 이 ㄷ이 ㅁ 앞에서 비음 ㄴ으로 바뀌어요. 뒤의 ㅁ을 그대로 복사하지 않아요."],
   ["값이", "조사 ‘이’가 붙었을 때의 발음은?", ["[가비]", "[갑씨]", "[갑시]", "[가씨]"], 2, "ㅄ의 ㅂ은 앞 음절에 남고, ㅅ은 뒤로 이어지면서 된소리 ㅆ으로 발음돼요. 받침을 먼저 하나로 줄이지 마세요."],
   ["맑게", "표준 발음은?", ["[말께]", "[막께]", "[말게]", "[마께]"], 1, "용언 어간의 ㄺ은 뒤에 ㄱ으로 시작하는 어미가 오면 ㄹ로 발음해요. ‘맑다[막따]’와 비교해 보세요."],
   ["넓다", "‘넓다’의 표준 발음은?", ["[넙따]", "[널다]", "[너따]", "[널따]"], 4, "이때 겹받침 ㄼ 중 ㄹ이 남고, 어미의 ㄷ은 ㄸ으로 발음해요. ‘밟다[밥따]’와 달라요."],
   ["밟다", "‘밟다’의 표준 발음은?", ["[발따]", "[바따]", "[밥따]", "[밥다]"], 3, "‘밟-’은 자음 앞에서 예외적으로 ㅂ이 남아요. 뒤의 ㄷ이 된소리 ㄸ으로 바뀌어 [밥따]가 돼요."],
   ["닭만", "‘닭’에 조사 ‘만’이 붙으면?", ["[닥만]", "[달만]", "[담만]", "[당만]"], 4, "자음 앞에서 ㄺ 중 ㄱ이 남아요. 남은 ㄱ이 ㅁ 앞에서 ㅇ으로 바뀌므로 [당만]이에요."],
   ["막일 → [망닐]", "‘일’에 ㄴ이 생긴 뒤 ㄱ에 일어난 변화는?", ["비음화", "유음화", "된소리되기", "자음군 단순화"], 1, "‘막’과 ‘일’이 합쳐져 ㄴ이 첨가돼요. 새로 생긴 ㄴ 앞에서 받침 ㄱ이 비음 ㅇ으로 바뀌어요."],
   ["담력", "‘담력’의 표준 발음은?", ["[달력]", "[담녁]", "[담력]", "[단녁]"], 2, "ㅁ 뒤에서 ㄹ은 비음 ㄴ으로 바뀌어요. 앞의 ㅁ까지 ㄹ로 바꾸어 [달력]이라고 읽지 않도록 조심하세요."],
   ["굳히다 → [구치다]", "‘ㄷ＋ㅎ’이 ㅌ으로 합쳐진 뒤 일어나는 변화는?", ["유음화", "구개음화", "비음화", "된소리되기"], 2, "‘굳-’의 ㄷ과 ‘-히-’의 ㅎ이 합쳐져 ㅌ이 되고, 이 ㅌ이 ㅣ 앞에서 ㅊ으로 바뀌어요. 축약과 교체가 함께 나타나요."],
   ["끊어 → [끄너]", "겹받침 ㄶ은 어떻게 발음될까요?", ["ㄴ이 탈락하고 ㅎ이 이어져요.", "ㄴ과 ㅎ이 합쳐져 ㄴ이 돼요.", "ㅎ이 탈락하고 ㄴ이 이어져요.", "ㄶ이 모두 탈락해요."], 3, "모음으로 시작하는 어미 ‘-어’ 앞에서 ㅎ이 탈락해요. 남은 ㄴ이 ‘어’의 첫소리 자리로 넘어가요."],
   ["밭을 · 밭이", "두 말을 차례대로 바르게 읽은 것은?", ["[바들] · [바지]", "[바츨] · [바티]", "[바틀] · [바티]", "[바틀] · [바치]"], 4, "‘을’ 앞에서는 ㅌ이 그대로 이어져요. 조사 ‘이’ 앞에서는 ㅌ이 ㅊ으로 바뀌는 구개음화가 일어나요."],
   ["꽃 위", "한 덩어리로 이어 읽을 때의 발음은?", ["[꼬뒤]", "[꼬취]", "[꼬튀]", "[꼬쥐]"], 1, "‘위’는 뜻을 지닌 명사예요. 받침 ㅊ을 대표음 ㄷ으로 바꿔 이어 읽어요. 조사와 결합한 ‘꽃이[꼬치]’와 다르죠."],
  ],
  [
   ["결단력", "‘결단력’의 표준 발음은?", ["[결딴녁]", "[결단녁]", "[결딸력]", "[결달력]"], 1, "한자어에서 ㄹ 받침 뒤의 ㄷ이 ㄸ으로 나요. ‘결단’ 뒤의 ‘력’은 [녁]이므로 두 부분을 함께 살펴야 해요."],
   ["생산량 · 신라", "두 말의 ‘ㄴ＋ㄹ’을 차례대로 읽으면?", ["[ㄹㄹ] · [ㄹㄹ]", "[ㄴㄴ] · [ㄴㄴ]", "[ㄹㄹ] · [ㄴㄴ]", "[ㄴㄴ] · [ㄹㄹ]"], 4, "‘생산량[생산냥]’은 ㄹ이 ㄴ으로 바뀌는 예외예요. ‘신라[실라]’에서는 ㄴ이 ㄹ로 바뀌어요."],
   ["독립 → [동닙]", "원래의 ‘ㄱ＋ㄹ’이 어떤 두 소리가 됐나요?", ["ㄱ은 ㄴ, ㄹ은 ㅇ", "ㄱ은 ㄹ, ㄹ은 ㄴ", "ㄱ은 ㅇ, ㄹ은 ㄴ", "ㄱ은 ㅇ, ㄹ은 ㄹ"], 3, "ㄱ 뒤의 ㄹ이 ㄴ으로 바뀌고, 이 ㄴ 앞에서 ㄱ이 ㅇ으로 바뀌어요. 유음화로 처리하면 [동닙]을 설명할 수 없어요."],
   ["색연필", "두 번째 음절이 [년]이 되는 까닭은?", ["받침 ㄱ이 ㄴ으로 바뀌어서", "‘연’ 앞에 ㄴ이 첨가돼서", "‘연’의 받침 ㄴ이 앞으로 옮겨서", "두 모음이 하나로 합쳐져서"], 2, "‘색’과 ‘연필’ 사이에 ㄴ이 첨가돼요. 그 영향으로 첫 음절의 ㄱ도 ㅇ으로 바뀌어 [생년필]이 돼요."],
   ["꽃잎 → [꼰닙]", "두 ㄴ의 출처를 바르게 짚은 것은?", ["앞은 받침의 변화, 뒤는 첨가", "앞은 첨가, 뒤는 받침의 변화", "둘 다 원래 있던 받침의 변화", "둘 다 새로 첨가된 자음"], 1, "‘잎’ 앞에 ㄴ이 첨가돼요. ‘꽃’의 ㅊ은 대표음 ㄷ을 거쳐 ㄴ으로 바뀌고, 마지막 ㅍ은 ㅂ으로 발음해요."],
   ["핥는", "표준 발음과 관련된 현상을 짝지으면?", ["[할른] · 비음화", "[한는] · 비음화", "[할른] · 유음화", "[핟는] · 구개음화"], 3, "겹받침 ㄾ에서 ㅌ이 탈락해 ㄹ이 남아요. ‘-는’의 ㄴ이 앞의 ㄹ을 닮아 ㄹ로 바뀌어요."],
   ["닭이 · 닭만", "ㄹ과 ㄱ이 모두 발음되는 경우는?", ["‘닭만’에서만 ㄹ과 ㄱ이 모두 나요.", "‘닭이’에서만 ㄹ과 ㄱ이 모두 나요.", "두 말 모두 ㄱ만 그대로 나요.", "두 말 모두 ㄹ만 그대로 나요."], 2, "‘닭이[달기]’는 ㄱ이 뒤로 이어져 ㄹ과 ㄱ 모두 들려요. ‘닭만[당만]’에서는 ㄹ이 탈락하고 ㄱ은 ㅇ으로 바뀌어요."],
   ["넓죽하다", "‘넓다’와 비교해 바르게 읽은 것은?", ["[널쭈카다]", "[넙주카다]", "[널주카다]", "[넙쭈카다]"], 4, "‘넓다[널따]’와 달리 ‘넓죽하다’에서는 ㄼ이 ㅂ으로 나요. ㅈ은 ㅉ으로, ㄱ과 ㅎ은 합쳐져 ㅋ으로 발음해요."],
   ["읽고 · 읽는", "두 말의 첫 음절 받침을 차례로 고르면?", ["ㄱ · ㄱ", "ㄹ · ㅇ", "ㄱ · ㅇ", "ㄹ · ㄴ"], 2, "‘읽고[일꼬]’는 ㄱ 앞이라 ㄹ이 남아요. ‘읽는[잉는]’은 ㄱ이 남았다가 ㄴ 앞에서 ㅇ으로 바뀌어요."],
   ["솔잎 → [솔립]", "두 번째 ㄹ이 생기는 과정은?", ["ㄴ 첨가와 유음화", "ㄹ 탈락과 비음화", "구개음화와 연음", "된소리되기와 축약"], 1, "‘잎’ 앞에 첨가된 ㄴ이 ‘솔’의 ㄹ을 닮아 ㄹ로 바뀌어요. 두 번째 ㄹ은 첫 번째 ㄹ이 뒤로 옮겨 간 소리가 아니에요."],
   ["밟는 · 넓다", "겹받침 ㄼ이 최종적으로 실현되는 소리는?", ["ㅂ · ㄹ", "ㄹ · ㅂ", "ㅁ · ㄹ", "ㅁ · ㅂ"], 3, "‘밟는’은 ㅂ이 남아 ㄴ 앞에서 ㅁ이 되므로 [밤는]이에요. ‘넓다’에서는 ㄹ이 남아 [널따]가 돼요."],
   ["꽃이 · 꽃 위 · 꽃잎", "둘째 음절 첫소리를 차례로 고르면?", ["ㅊ · ㅊ · ㅇ", "ㄷ · ㅌ · ㄴ", "ㅊ · ㄷ · ㅊ", "ㅊ · ㄷ · ㄴ"], 4, "‘꽃이[꼬치]’는 연음, ‘꽃 위[꼬뒤]’는 대표음으로 바꾼 뒤 연음, ‘꽃잎[꼰닙]’은 ㄴ 첨가가 일어나요."],
  ],
 ],
};
const paths={back:'m15 5-7 7 7 7',next:'m9 5 7 7-7 7',retry:'M3 5v6h6M3 11a9 9 0 1 1 2 7',right:'m5 12 4 4L19 6',miss:'M6 6l12 12M6 18 18 6'};
const glyph=k=>`<svg class="qs-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[k]}"/></svg>`;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function shuffle(){
 const indices=[1,2,3,4];
 for(let i=3;i>0;i--){
  const j=Math.floor(Math.random()*(i+1));
  [indices[i],indices[j]]=[indices[j],indices[i]];
 }
 return indices;
}
function build(kind){
 return bank[kind].map((rows,j)=>rows.map(([cue,prompt,options,key,note],k)=>({
  id:kind+'-'+(j+1)+'-'+String(k+1).padStart(2,'0'),cue,prompt,options,key,note,level:j+1
 })));
}
function mount(container,{kind,signed=false,call,rewardLink}){
 if(!Object.hasOwn(courses,kind))throw new Error('Unknown practice topic');
 const course=courses[kind],levels=build(kind),all=levels.flat(),ids=new Set(all.map(q=>q.id));
 window.StudentPreview?.registerQuick?.(all);
 const seen=new Map(),root=document.createElement('div');
 let active=true,run=[],position=0,passed=0,mode='',selected=null,status='',revision=0;
 root.className='qs';
 container.replaceChildren(root);
 function draw(html,view,focus=true){
  if(!active)return;
  root.dataset.view=view;
  root.innerHTML=html;
  if(focus){
   window.scrollTo(0,0);
   root.querySelector('[data-focus]')?.focus({preventScroll:true});
  }
 }
 const correct=rows=>rows.filter(q=>seen.get(q.id)===true);
 const missed=rows=>rows.filter(q=>seen.get(q.id)===false);
 const unanswered=rows=>rows.filter(q=>!seen.has(q.id));
 const meter=(n,total)=>`<progress class="qs-meter" value="${n}" max="${total}" aria-label="학습 진행도"></progress>`;
 const back=`<button type="button" class="qs-back" data-qs="list" aria-label="${course.title} 단계 목록">${glyph('back')}<span>${course.title}</span></button>`;
 const main=(action,text)=>`<button type="button" class="qs-primary" data-qs="${action}">${text} ${glyph('next')}</button>`;
 function menu(focus=true){
  const wrong=missed(all).length;
  const rows=levels.map((rows,i)=>{
   const n=correct(rows).length,done=n===rows.length;
   const name=course.labels[i],miss=missed(rows).length;
   const info=done?'다시 풀기':unanswered(rows).length?(n+miss?'이어 풀기':'시작하기'):'오답 풀기';
   return `<button type="button" class="qs-level" data-qs="start" data-lv="${i+1}" aria-label="Lv.${i+1} ${name} ${info}, ${rows.length}문항 중 ${n}문항 정답">
     <span class="qs-lv">Lv.${i+1}</span><span class="qs-level-body">
      <strong>${name}</strong><span class="qs-progress"><span class="qs-rail"><span style="width:${100*n/rows.length}%"></span></span><span>${n} / ${rows.length}</span></span></span>
     ${done?glyph('retry'):glyph('next')}</button>`;
  }).join('');
  draw(`<header class="qs-bar"><a class="qs-back" href="${signed?'#home':'#literature'}" aria-label="${signed?'홈':'학습 목록'}으로">${glyph('back')}</a>
    <h1 tabindex="-1" data-focus>${course.title}</h1><span class="qs-count">정답 ${correct(all).length} / ${all.length}</span></header>
   <div class="qs-levels">${rows}</div>
   ${wrong?`<button type="button" class="qs-review" data-qs="review">${glyph('retry')} 오답 ${wrong}문항 다시 풀기</button>`:''}
   ${!signed?'<p class="qs-small">로그인하고 풀면 진도와 오답이 남아요.</p>':''}`,'menu',focus);
 }
 async function init(){
  if(!signed){menu(false);return}
  const ticket=++revision;
  draw('<p class="qs-placeholder" role="status">진도를 확인하고 있어요.</p>','load',false);
  try{
   const result=await call('quick_progress',{kind});
   if(!active||ticket!==revision)return;
   if(!Array.isArray(result?.items))throw Error();
   for(const item of result.items){
    if(ids.has(item?.id)&&typeof item.correct==='boolean')seen.set(item.id,item.correct);
   }
   menu(false);
  }catch{
   if(active&&revision===ticket)draw(`<a class="qs-back" href="#home">${glyph('back')} 홈으로</a><p class="qs-placeholder" role="alert">진도를 불러오지 못했어요.</p>${main('reload','다시 시도')}`,'load');
  }
 }
 function start(rows,type){
  if(!rows.length){menu();return}
  mode=type;run=rows;position=0;passed=0;question();
 }
 function head(q){
  const title=mode==='review'?'오답 복습':'Lv.'+q.level;
  return `<header class="qs-bar">${back}<span class="qs-tag">${title}</span><span class="qs-count">${position+1} / ${run.length}</span></header>${meter(position+(selected?1:0),run.length)}`;
 }
 function question(){
  const q=run[position];
  selected=null;status='question';
  const idiom=kind==='idiom';
  const choices=shuffle().map((number,index)=>`<button type="button" class="qs-choice" data-qs="pick" data-pick="${number}"><span aria-hidden="true">${index+1}</span>${esc(q.options[number-1])}</button>`).join('');
  draw(`${head(q)}<div class="qs-cue">
    <h2 data-focus tabindex="-1">${esc(q.cue)}</h2>
    ${idiom?`<p lang="ko" class="qs-hanja">${esc(q.prompt)}</p>`:''}
    <p id="qs-instruction">${idiom?'알맞은 뜻을 고르세요.':esc(q.prompt)}</p></div>
   <div class="qs-choices" role="group" aria-labelledby="qs-instruction">${choices}</div>
   ${idiom?'':'<p class="qs-small">발음 표기에서 장단은 생략했어요.</p>'}`,'play');
 }
 function feedback(q,ok,state){
  status=state;
  const next=position+1===run.length?'결과 보기':'다음 문제';
  const foot=state==='failed'?
   '<p class="qs-error" role="alert">기록이 저장되지 않았어요.</p>'+main('save','다시 저장'):
   state==='saving'?'<button class="qs-primary" type="button" disabled aria-busy="true">저장 중…</button>':main('next',next);
  // On a slow connection students can start reading before the write finishes.
  // Keep their focus and scroll position when enabling the next action.
  const footer=signed&&state!=='saving'&&root.querySelector('.qs-foot');
  if(footer){footer.innerHTML=foot;return}
  draw(`${head(q)}<section class="qs-result">
    <h2 class="${ok?'qs-ok':'qs-miss'}" tabindex="-1" data-focus>${glyph(ok?'right':'miss')}${ok?'정답이에요':'다시 짚어 볼까요?'}</h2>
    <h3>${esc(q.cue)}${kind==='idiom'?` <small>${esc(q.prompt)}</small>`:''}</h3>
    ${kind==='sound'?`<p class="qs-stem">${esc(q.prompt)}</p>`:''}
    <p class="qs-answer"><span>정답</span>${esc(q.options[q.key-1])}</p>
    ${ok?'':`<p class="qs-answer qs-pick"><span>내 답</span>${esc(q.options[selected-1])}</p>`}
    <p class="qs-reason">${esc(q.note)}</p></section><footer class="qs-foot">${foot}</footer>`,'feedback',state==='saving'||!signed);
 }
 async function save(){
  const q=run[position],ok=selected===q.key,ticket=++revision;
  if(signed){
   feedback(q,ok,'saving');
   try{
    const reply=await call('quick_answer',{kind,id:q.id,pick:selected});
    if(!active||revision!==ticket)return;
    if(!reply?.ok||reply.correct!==ok)throw Error();
   }catch{
    if(active&&revision===ticket)feedback(q,ok,'failed');
    return;
   }
  }
  seen.set(q.id,ok);
  if(ok)passed++;
  feedback(q,ok,'marked');
 }
 function summary(){
  status='summary';
  const wrong=missed(run).length;
  const title=mode==='review'?'오답 복습':course.title+' Lv.'+run[0].level;
  const nextLevel=mode!=='review'&&run[0].level<3?run[0].level+1:0;
  const nextMissing=nextLevel&&unanswered(levels[nextLevel-1]).length;
  draw(`<div class="qs-bar">${back}</div><section class="qs-end"><small>${title}</small>
   <h2 data-focus tabindex="-1">${run.length}문항 중 ${passed}문항 정답</h2>
   ${meter(passed,run.length)}
   <p>${wrong?'틀린 '+wrong+'문항을 한 번 더 풀어 보세요.':'이번 문제를 모두 맞혔어요.'}</p></section>
   ${wrong?main('retry','오답 다시 풀기'):nextMissing?main('advance','Lv.'+nextLevel+' 시작하기'):main('list','단계 목록')}
   ${wrong||nextMissing?'<button type="button" class="qs-review" data-qs="list">단계 목록</button>':''}
   ${signed&&rewardLink?rewardLink():''}`,'summary');
 }
 function click(event){
  const button=event.target.closest('[data-qs]');
  if(!active||!button||button.disabled||!root.contains(button))return;
  const act=button.dataset.qs;
  if(act==='reload')return init();
  if(act==='list'){
   if(status==='saving')return;
   status='menu';return menu();
  }
  if(act==='start'||act==='advance'){
   const rows=levels[(act==='start'?Number(button.dataset.lv):run[0].level+1)-1];
   const fresh=unanswered(rows),wrong=missed(rows);
   if(fresh.length)return start(fresh,'normal');
   if(wrong.length)return start(wrong,'review');
   return start(rows,'again');
  }
  if(act==='review')return start(missed(all),'review');
  if(act==='retry')return start(missed(run),'review');
  if(act==='pick'&&status==='question'){
   const pick=Number(button.dataset.pick);
   if(![1,2,3,4].includes(pick))return;
   selected=pick;return save();
  }
  if(act==='save'&&status==='failed')return save();
  if(act==='next'&&status==='marked'){
   if(position+1===run.length)return summary();
   position++;question();
  }
 }
 root.addEventListener('click',click);
 init();
 return ()=>{
  active=false;revision++;root.removeEventListener('click',click);root.remove();
 };
}
window.QuickStudy=Object.freeze({mount});
})();
