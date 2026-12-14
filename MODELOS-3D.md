# Modelos 3D — fontes e licenças (Etapa 5)

Os modelos abaixo são distribuídos gratuitamente na [Poly Pizza](https://poly.pizza), baixados dos arquivos `.glb` públicos (`https://static.poly.pizza/<uuid>.glb`) e versionados nesta pasta `modelos/` (GLB binário, sem dependências externas). Todos são **CC0 1.0** (domínio público): podem ser usados, modificados e redistribuídos sem atribuição obrigatória — a atribuição abaixo é registrada por transparência.

| Arquivo no repo | Modelo | Autor | Licença | Página | Arquivo original (Poly Pizza) | Tamanho |
|---|---|---|---|---|---|---|
| `modelos/corpo-homem.glb` | Man | Quaternius | CC0 1.0 | https://poly.pizza/m/fjHyMd5Wxw | https://static.poly.pizza/985eacbf-9dde-44b7-9270-4e35c8400b13.glb | 498.160 bytes |
| `modelos/corpo-mulher.glb` | Woman Casual | Quaternius | CC0 1.0 | https://poly.pizza/m/jpKRgGDxhk | https://static.poly.pizza/51d5abdd-bbb87-4b8d-9967-21738ffb8437.glb | 586.108 bytes |
| `modelos/corpo-vestido.glb` | Woman in Dress | Quaternius | CC0 1.0 | https://poly.pizza/m/zMyPlQXBzq | https://static.poly.pizza/a642af96-e239-4c5f-b50d-7661ff51deec.glb | 481.600 bytes |

## Como são usados no provador

- Cada corpo já vem vestido (camiseta/calça ou vestido). No provador, os materiais `Shirt`/`Shirt2`, `Pants` e `Dress` são recoloreados com a `cor` do produto selecionado (ou a cor escolhida no painel de estampa), então a peça aparece vestida no corpo humano.
- O campo opcional `modelo3d` no `catalogo.json` aponta o GLB que representa o produto. Sem esse campo (ou se o modelo falhar ao carregar), a loja volta automaticamente ao manequim de cilindros com as peças atuais — nada muda para o cliente.
- Os corpos são normalizados no código para ~1,70 m de altura (caixa envolvente `Box3`), com a frente local `+Z` voltada para o espelho, preservando o decal de estampa personalizada, o espelho `Reflector`, o botão de WhatsApp, o modo desktop e o botão VR.

## Modelos avaliados e não utilizados

- Peças de roupa isoladas da Poly Pizza (ex.: “T-shirt” de Poly by Google, CC-BY 3.0) foram testadas, mas vieram em escala/orientação incompatíveis com o corpo e foram descartadas — vestir o corpo recoloreado ficou mais fiel e sem custo de licença.
